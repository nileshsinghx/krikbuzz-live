import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { playEventSfx } from '../utils/sfx';
import type { FlashEvent } from '../components/EventFlash';
import type {
  BallEvent,
  ChatMessage,
  InningsSummaryData,
  LeaderboardEntry,
  MatchDetail,
  MatchSummary,
  PredictionDistribution,
  WsServerMessage,
} from '../types';

export type ConnectionStatus = 'connecting' | 'live' | 'reconnecting' | 'offline';

const CACHE_PREFIX = 'krikbuzz_cache_';

function loadCachedDetail(matchId: string): MatchDetail | null {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${matchId}`);
    return raw ? (JSON.parse(raw) as MatchDetail) : null;
  } catch {
    return null;
  }
}

function saveCachedDetail(matchId: string, detail: MatchDetail): void {
  try {
    localStorage.setItem(`${CACHE_PREFIX}${matchId}`, JSON.stringify(detail));
  } catch {
    // ignore storage quota errors
  }
}

export function useLiveMatch(
  matchId: string,
  wicketAlertsEnabled: boolean,
  sfxEnabled: boolean
) {
  const [detail, setDetail] = useState<MatchDetail | null>(() => loadCachedDetail(matchId));
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [summaries, setSummaries] = useState<InningsSummaryData[]>([]);
  const [distribution, setDistribution] = useState<PredictionDistribution | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [lastSeq, setLastSeq] = useState<number>(0);
  const [liveViewers, setLiveViewers] = useState<number>(1);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [replayedCount, setReplayedCount] = useState<number>(0);
  const [replayedSeqs, setReplayedSeqs] = useState<Set<number>>(() => new Set());
  const [dropCountdown, setDropCountdown] = useState<number>(0);
  const [flash, setFlash] = useState<FlashEvent | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const lastSeqRef = useRef<number>(0);
  const wicketAlertsRef = useRef<boolean>(wicketAlertsEnabled);
  const sfxRef = useRef<boolean>(sfxEnabled);
  const wsRef = useRef<WebSocket | null>(null);
  const dropTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const isSimulatingDropRef = useRef<boolean>(false);
  const inReplayBatchRef = useRef<boolean>(false);
  const reconnectFnRef = useRef<(() => void) | null>(null);

  wicketAlertsRef.current = wicketAlertsEnabled;
  sfxRef.current = sfxEnabled;

  const showFlash = useCallback((evt: FlashEvent, ms = 2600) => {
    setFlash(evt);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = window.setTimeout(() => setFlash(null), ms);
    if (sfxRef.current) {
      playEventSfx(evt.kind);
    }
  }, []);

  const refreshDetail = useCallback(async () => {
    try {
      const res = await api.getMatchDetail(matchId);
      setDetail(res.match);
      saveCachedDetail(matchId, res.match);
      setSummaries(res.match.inningsSummaries || []);
      setError(null);
      if (res.match.lastSeq > lastSeqRef.current && !isSimulatingDropRef.current) {
        lastSeqRef.current = res.match.lastSeq;
        setLastSeq(res.match.lastSeq);
      }
      if (res.match.nextPredictableOver) {
        api
          .getPredictionDistribution(matchId, res.match.innings, res.match.nextPredictableOver)
          .then((d) => setDistribution(d.distribution))
          .catch(() => {});
      }
      return res.match;
    } catch (err) {
      const cached = loadCachedDetail(matchId);
      if (cached) {
        setDetail(cached);
        setStatus('offline');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to load match data');
      }
      return null;
    }
  }, [matchId]);

  const refreshLeaderboard = useCallback(async () => {
    try {
      const res = await api.getLeaderboard(matchId);
      setLeaderboard(res.leaderboard);
    } catch {
      // ignore transient error
    }
  }, [matchId]);

  // Initial HTTP hydration
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    Promise.all([
      refreshDetail(),
      api.getChat(matchId).catch(() => null),
      api.getLeaderboard(matchId).catch(() => null),
      api.health().catch(() => null),
    ]).then(([matchData, chatData, lbData, healthData]) => {
      if (!active) return;
      if (healthData && typeof healthData.wsClients === 'number') {
        setLiveViewers(Math.max(1, healthData.wsClients));
      }
      // Hydrate directly from match detail's current-round recentBalls so seq > 500
      // always shows the full latest ball-by-ball feed, Recent strip, and Over Blocks!
      if (matchData?.recentBalls) {
        const sorted = [...matchData.recentBalls].sort((a, b) => b.seq - a.seq);
        setBalls(sorted);
        if (matchData.lastSeq > lastSeqRef.current) {
          lastSeqRef.current = matchData.lastSeq;
          setLastSeq(matchData.lastSeq);
        }
      }
      if (chatData?.messages) setChat(chatData.messages);
      if (lbData?.leaderboard) setLeaderboard(lbData.leaderboard);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [matchId, refreshDetail]);

  // Judge/Demo feature: intentionally drop WS for 6 seconds while simulator keeps bowling,
  // then reconnect with ?since=<lastSeq> so viewers literally watch missed balls replay in order!
  const simulateNetworkDrop = useCallback((durationSec = 6) => {
    if (isSimulatingDropRef.current) return;
    isSimulatingDropRef.current = true;
    setDropCountdown(durationSec);
    setStatus('offline');
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    let remaining = durationSec;
    const tick = window.setInterval(() => {
      remaining -= 1;
      setDropCountdown(Math.max(0, remaining));
      if (remaining <= 0) {
        window.clearInterval(tick);
        isSimulatingDropRef.current = false;
        inReplayBatchRef.current = true;
        reconnectFnRef.current?.();
      }
    }, 1000);
    dropTimerRef.current = tick;
  }, []);

  // WebSocket with automatic exponential backoff, RTT latency, and ?since=<lastSeq> replay
  useEffect(() => {
    let disposed = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let attempt = 0;

    const triggerWicketNotification = (ball: BallEvent) => {
      if (!wicketAlertsRef.current || !ball.isWicket) return;
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      const title = `WICKET! ${ball.dismissedBatter || ball.batter} out`;
      const body = `${ball.bowler} strikes (${ball.wicketType || 'out'}) · ${ball.score.runs}/${ball.score.wickets} (${ball.score.overs} ov)`;
      try {
        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
          navigator.serviceWorker.ready
            .then((reg) =>
              reg.showNotification(title, {
                body,
                icon: '/icon.svg',
                badge: '/icon.svg',
                tag: `wicket-${ball.matchId}-${ball.seq}`,
              })
            )
            .catch(() => new Notification(title, { body, icon: '/icon.svg' }));
        } else {
          new Notification(title, { body, icon: '/icon.svg' });
        }
      } catch {
        // Notification blocked or unsupported
      }
    };

    const connect = () => {
      if (disposed || isSimulatingDropRef.current) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const sinceParam = lastSeqRef.current > 0 ? `&since=${lastSeqRef.current}` : '';
      const url = `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}${sinceParam}`;

      setStatus(attempt === 0 ? 'connecting' : 'reconnecting');
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;
        attempt = 0;
        setStatus('live');
        // Immediate ping to measure live WS RTT latency
        ws.send(JSON.stringify({ type: 'ping', clientTs: Date.now() }));
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping', clientTs: Date.now() }));
          }
        }, 10000);
      };

      ws.onmessage = (event) => {
        if (disposed) return;
        try {
          const msg = JSON.parse(event.data as string) as WsServerMessage;
          if (msg.type === 'pong') {
            if (typeof msg.clientTs === 'number') {
              setLatencyMs(Math.max(1, Date.now() - msg.clientTs));
            }
          } else if (msg.type === 'ball') {
            const wasReplayed = inReplayBatchRef.current;
            if (wasReplayed) {
              setReplayedSeqs((prev) => {
                const next = new Set(prev);
                next.add(msg.seq);
                return next;
              });
            }
            setBalls((prev) => {
              if (prev.some((b) => b.seq === msg.seq)) return prev;
              return [msg, ...prev].sort((a, b) => b.seq - a.seq).slice(0, 120);
            });
            if (msg.seq > lastSeqRef.current) {
              lastSeqRef.current = msg.seq;
              setLastSeq(msg.seq);
            }
            setDetail((prev) => {
              if (!prev) return prev;
              const next: MatchDetail = {
                ...prev,
                score: msg.score,
                innings: msg.innings,
                round: msg.round,
                lastSeq: Math.max(prev.lastSeq, msg.seq),
                currentStriker: msg.batter,
                currentNonStriker: msg.nonStriker,
                currentBowler: msg.bowler,
              };
              saveCachedDetail(matchId, next);
              return next;
            });

            // Trigger broadcast flash for big live moments (skip flood during replay)
            if (!wasReplayed) {
              if (msg.isWicket) {
                showFlash({
                  id: `w-${msg.seq}`,
                  kind: 'wicket',
                  title: `WICKET! ${msg.dismissedBatter || msg.batter}`,
                  subtitle: `${msg.bowler} strikes · ${msg.score.runs}/${msg.score.wickets} (${msg.score.overs} ov)`,
                });
              } else if (msg.batRuns === 6) {
                showFlash({
                  id: `6-${msg.seq}`,
                  kind: 'six',
                  title: `MASSIVE SIX!`,
                  subtitle: `${msg.batter} sends ${msg.bowler} into the stands`,
                });
              } else if (msg.batRuns === 4) {
                showFlash({
                  id: `4-${msg.seq}`,
                  kind: 'four',
                  title: `FOUR!`,
                  subtitle: `${msg.batter} finds the boundary off ${msg.bowler}`,
                });
              }
              triggerWicketNotification(msg);
            }
          } else if (msg.type === 'commentary') {
            setBalls((prev) =>
              prev.map((b) => (b.seq === msg.seq ? { ...b, commentary: msg.commentary } : b))
            );
          } else if (msg.type === 'chat') {
            setChat((prev) => {
              if (prev.some((m) => m.id === msg.message.id)) return prev;
              return [...prev, msg.message].slice(-100);
            });
          } else if (msg.type === 'leaderboard') {
            setLeaderboard(msg.leaderboard);
          } else if (msg.type === 'prediction_distribution') {
            setDistribution(msg.distribution);
          } else if (msg.type === 'viewers') {
            setLiveViewers(Math.max(1, msg.count));
          } else if (msg.type === 'innings_summary') {
            setSummaries((prev) => {
              const filtered = prev.filter(
                (s) => !(s.round === msg.data.round && s.innings === msg.data.innings)
              );
              return [...filtered, msg.data].sort((a, b) => a.innings - b.innings);
            });
          } else if (msg.type === 'match_state') {
            const m: MatchSummary = msg.match;
            setDetail((prev) => {
              if (!prev) return prev;
              const next = { ...prev, ...m };
              saveCachedDetail(matchId, next);
              return next;
            });
            void refreshDetail();
          } else if (msg.type === 'replay_complete') {
            inReplayBatchRef.current = false;
            if (msg.replayedCount > 0) {
              setReplayedCount(msg.replayedCount);
              showFlash(
                {
                  id: `rep-${Date.now()}`,
                  kind: 'replay',
                  title: `Caught Up +${msg.replayedCount} Missed Ball${msg.replayedCount === 1 ? '' : 's'}`,
                  subtitle: `Zero gaps · synced cleanly to seq #${msg.lastSeq}`,
                },
                3200
              );
              window.setTimeout(() => setReplayedCount(0), 5000);
              window.setTimeout(() => setReplayedSeqs(new Set()), 8000);
            }
          }
        } catch {
          // ignore malformed WS frames
        }
      };

      ws.onclose = () => {
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (disposed || isSimulatingDropRef.current) return;
        setStatus(navigator.onLine ? 'reconnecting' : 'offline');
        attempt += 1;
        const delay = Math.min(8000, 600 * Math.pow(1.6, attempt));
        reconnectTimer = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    reconnectFnRef.current = () => {
      attempt = 0;
      connect();
    };

    const handleOnline = () => {
      if (!disposed && !isSimulatingDropRef.current && (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED)) {
        attempt = 0;
        connect();
      }
    };
    const handleOffline = () => {
      if (!disposed) setStatus('offline');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    connect();

    return () => {
      disposed = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      if (dropTimerRef.current) clearInterval(dropTimerRef.current);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      wsRef.current?.close();
    };
  }, [matchId, refreshDetail, showFlash]);

  return {
    detail,
    balls,
    chat,
    leaderboard,
    summaries,
    distribution,
    status,
    lastSeq,
    liveViewers,
    latencyMs,
    replayedCount,
    replayedSeqs,
    dropCountdown,
    flash,
    loading,
    error,
    refreshDetail,
    refreshLeaderboard,
    simulateNetworkDrop,
  };
}
