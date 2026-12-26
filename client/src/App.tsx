import { useEffect, useState } from 'react';
import {
  BarChart3,
  MessageSquare,
  Radio,
  Sparkles,
  Target,
  AlertCircle,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from './hooks/useAuth';
import { useLiveMatch } from './hooks/useLiveMatch';
import { useTheme } from './hooks/useTheme';
import { api } from './api';
import { Header } from './components/Header';
import { Scoreboard } from './components/Scoreboard';
import { BallFeed } from './components/BallFeed';
import { MatchCharts } from './components/MatchCharts';
import { OverBlocks } from './components/OverBlocks';
import { LiveTelemetryModal } from './components/LiveTelemetryModal';
import { EventFlash } from './components/EventFlash';
import { PredictionsPanel } from './components/PredictionsPanel';
import { LeaderboardPanel } from './components/LeaderboardPanel';
import { ChatPanel } from './components/ChatPanel';
import { AskMatchPanel } from './components/AskMatchPanel';
import { ScorecardStats } from './components/ScorecardStats';
import { AdminControls } from './components/AdminControls';
import { AuthModal } from './components/AuthModal';

type MainTab = 'live' | 'charts' | 'stats';
type SideTab = 'predict' | 'chat' | 'ask';
type MobileTab = 'live' | 'charts' | 'predict' | 'chat' | 'ask' | 'stats';

export default function App() {
  const { user, login, signup, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [authOpen, setAuthOpen] = useState(false);
  const [opsOpen, setOpsOpen] = useState(false);
  const [mainTab, setMainTab] = useState<MainTab>('live');
  const [sideTab, setSideTab] = useState<SideTab>('predict');
  const [mobileTab, setMobileTab] = useState<MobileTab>('live');
  const [wicketAlerts, setWicketAlerts] = useState(false);
  const [sfxEnabled, setSfxEnabled] = useState(false);

  const matchId = 'demo';
  const live = useLiveMatch(matchId, wicketAlerts, sfxEnabled);

  // Power-user keyboard shortcuts (ignored when typing in inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      if (e.key === 'Escape') {
        if (authOpen) setAuthOpen(false);
        if (opsOpen) setOpsOpen(false);
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '1') {
        setMainTab('live');
        setMobileTab('live');
      } else if (e.key === '2') {
        setMainTab('charts');
        setMobileTab('charts');
      } else if (e.key === '3') {
        setMainTab('stats');
        setMobileTab('stats');
      } else if (e.key === 'm' || e.key === 'M') {
        setSfxEnabled((v) => !v);
      } else if (e.key === 't' || e.key === 'T') {
        toggleTheme();
      } else if (e.key === '/') {
        e.preventDefault();
        setSideTab('ask');
        setMobileTab('ask');
        window.setTimeout(() => {
          document.querySelector<HTMLInputElement>('input[aria-label="Ask the match question"]')?.focus();
        }, 40);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authOpen, opsOpen, toggleTheme]);

  const handleToggleWicketAlerts = async () => {
    if (wicketAlerts) {
      setWicketAlerts(false);
      return;
    }
    if (typeof Notification === 'undefined') {
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      setWicketAlerts(true);
      try {
        const vapid = await api.getVapidKey();
        if (vapid.enabled && vapid.publicKey && 'serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.ready;
          const existing = await reg.pushManager.getSubscription();
          const sub =
            existing ||
            (await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(vapid.publicKey),
            }));
          await api.subscribePush(sub.toJSON());
        }
      } catch {
        // Fallback: in-tab ServiceWorker notification still works when WS delivers a wicket!
      }
    }
  };

  return (
    <div className="min-h-dvh pb-20 text-slate-100 lg:pb-8">
      <EventFlash event={live.flash} />

      <Header
        status={live.status}
        lastSeq={live.lastSeq}
        liveViewers={live.liveViewers}
        latencyMs={live.latencyMs}
        replayedCount={live.replayedCount}
        dropCountdown={live.dropCountdown}
        user={user}
        wicketAlerts={wicketAlerts}
        sfxEnabled={sfxEnabled}
        theme={theme}
        onToggleTheme={toggleTheme}
        onToggleWicketAlerts={handleToggleWicketAlerts}
        onToggleSfx={() => setSfxEnabled((v) => !v)}
        onSimulateDrop={() => live.simulateNetworkDrop(6)}
        onOpenOps={() => setOpsOpen(true)}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={logout}
      />

      <main className="mx-auto max-w-7xl px-3 pt-3 sm:px-5 sm:pt-4">
        {live.loading && !live.detail ? (
          <div className="space-y-4">
            <div className="h-56 animate-pulse rounded-2xl border border-white/10 bg-white/5" />
            <div className="h-72 animate-pulse rounded-2xl border border-white/10 bg-white/5" />
          </div>
        ) : live.error && !live.detail ? (
          <div
            role="alert"
            className="flex flex-col items-center gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-8 text-center"
          >
            <AlertCircle className="h-8 w-8 text-rose-400" />
            <h2 className="text-base font-bold text-white">Unable to connect to Krikbuzz Live</h2>
            <p className="text-xs text-rose-200">{live.error}</p>
            <button
              type="button"
              onClick={() => void live.refreshDetail()}
              className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950"
            >
              Retry
            </button>
          </div>
        ) : live.detail ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Left / Primary Broadcast Column */}
            <div className="space-y-4 lg:col-span-7 xl:col-span-8">
              <Scoreboard match={live.detail} recentBalls={live.balls} liveViewers={live.liveViewers} />

              {user?.role === 'admin' && (
                <AdminControls matchId={matchId} paused={live.detail.paused} />
              )}

              {/* Desktop Left Tabs */}
              <div className="hidden lg:block">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div
                    role="tablist"
                    aria-label="Match view tabs"
                    className="inline-flex gap-1 rounded-xl border border-white/10 bg-black/30 p-1"
                  >
                    <button
                      role="tab"
                      aria-selected={mainTab === 'live'}
                      onClick={() => setMainTab('live')}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                        mainTab === 'live'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <Radio className="h-3.5 w-3.5" /> Live Feed
                    </button>
                    <button
                      role="tab"
                      aria-selected={mainTab === 'charts'}
                      onClick={() => setMainTab('charts')}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                        mainTab === 'charts'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <TrendingUp className="h-3.5 w-3.5" /> Analytics
                    </button>
                    <button
                      role="tab"
                      aria-selected={mainTab === 'stats'}
                      onClick={() => setMainTab('stats')}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                        mainTab === 'stats'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <BarChart3 className="h-3.5 w-3.5" /> Scorecard
                    </button>
                  </div>

                  <span className="hidden text-[10px] text-slate-500 xl:inline">
                    Shortcuts: <kbd className="rounded bg-white/10 px-1 py-0.5 font-mono text-slate-300">1</kbd>–
                    <kbd className="rounded bg-white/10 px-1 py-0.5 font-mono text-slate-300">3</kbd> tabs ·{' '}
                    <kbd className="rounded bg-white/10 px-1 py-0.5 font-mono text-slate-300">/</kbd> Ask AI ·{' '}
                    <kbd className="rounded bg-white/10 px-1 py-0.5 font-mono text-slate-300">T</kbd> Theme ·{' '}
                    <kbd className="rounded bg-white/10 px-1 py-0.5 font-mono text-slate-300">M</kbd> SFX
                  </span>
                </div>

                {mainTab === 'live' && (
                  <div className="space-y-4">
                    <OverBlocks
                      balls={live.balls}
                      round={live.detail.round}
                      innings={live.detail.innings}
                    />
                    <BallFeed
                      balls={live.balls}
                      summaries={live.summaries}
                      replayedSeqs={live.replayedSeqs}
                    />
                  </div>
                )}
                {mainTab === 'charts' && <MatchCharts match={live.detail} />}
                {mainTab === 'stats' && <ScorecardStats match={live.detail} />}
              </div>

              {/* Mobile Tab Content */}
              <div className="lg:hidden">
                {mobileTab === 'live' && (
                  <div className="space-y-3">
                    <OverBlocks
                      balls={live.balls}
                      round={live.detail.round}
                      innings={live.detail.innings}
                    />
                    <BallFeed
                      balls={live.balls}
                      summaries={live.summaries}
                      replayedSeqs={live.replayedSeqs}
                    />
                  </div>
                )}
                {mobileTab === 'charts' && <MatchCharts match={live.detail} />}
                {mobileTab === 'stats' && <ScorecardStats match={live.detail} />}
                {mobileTab === 'predict' && (
                  <div className="space-y-4">
                    <PredictionsPanel
                      match={live.detail}
                      user={user}
                      distribution={live.distribution}
                      onOpenAuth={() => setAuthOpen(true)}
                      onPredictionSaved={() => void live.refreshLeaderboard()}
                    />
                    <LeaderboardPanel entries={live.leaderboard} currentUserId={user?.id} />
                  </div>
                )}
                {mobileTab === 'chat' && (
                  <ChatPanel
                    matchId={matchId}
                    messages={live.chat}
                    user={user}
                    onOpenAuth={() => setAuthOpen(true)}
                  />
                )}
                {mobileTab === 'ask' && <AskMatchPanel matchId={matchId} />}
              </div>
            </div>

            {/* Desktop Right Interactive Column */}
            <aside className="hidden space-y-4 lg:col-span-5 lg:block xl:col-span-4">
              <div
                role="tablist"
                aria-label="Interactive fan tabs"
                className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-black/30 p-1"
              >
                <button
                  role="tab"
                  aria-selected={sideTab === 'predict'}
                  onClick={() => setSideTab('predict')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                    sideTab === 'predict'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Target className="h-3.5 w-3.5" /> Predict
                </button>
                <button
                  role="tab"
                  aria-selected={sideTab === 'chat'}
                  onClick={() => setSideTab('chat')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                    sideTab === 'chat'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5" /> Chat
                </button>
                <button
                  role="tab"
                  aria-selected={sideTab === 'ask'}
                  onClick={() => setSideTab('ask')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                    sideTab === 'ask'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" /> Ask AI
                </button>
              </div>

              {sideTab === 'predict' && (
                <div className="space-y-4">
                  <PredictionsPanel
                    match={live.detail}
                    user={user}
                    distribution={live.distribution}
                    onOpenAuth={() => setAuthOpen(true)}
                    onPredictionSaved={() => void live.refreshLeaderboard()}
                  />
                  <LeaderboardPanel entries={live.leaderboard} currentUserId={user?.id} />
                </div>
              )}
              {sideTab === 'chat' && (
                <ChatPanel
                  matchId={matchId}
                  messages={live.chat}
                  user={user}
                  onOpenAuth={() => setAuthOpen(true)}
                />
              )}
              {sideTab === 'ask' && <AskMatchPanel matchId={matchId} />}
            </aside>
          </div>
        ) : null}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Primary navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-emerald-500/15 bg-[#07110d]/95 backdrop-blur-xl lg:hidden"
      >
        <div className="grid grid-cols-6">
          {(
            [
              { id: 'live', label: 'Live', Icon: Radio },
              { id: 'charts', label: 'Charts', Icon: TrendingUp },
              { id: 'predict', label: 'Predict', Icon: Target },
              { id: 'chat', label: 'Chat', Icon: MessageSquare },
              { id: 'ask', label: 'Ask AI', Icon: Sparkles },
              { id: 'stats', label: 'Stats', Icon: BarChart3 },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = mobileTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setMobileTab(id)}
                className={`flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-semibold transition ${
                  active ? 'text-emerald-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onLogin={login}
        onSignup={signup}
      />

      <LiveTelemetryModal
        open={opsOpen}
        onClose={() => setOpsOpen(false)}
        status={live.status}
        lastSeq={live.lastSeq}
        latencyMs={live.latencyMs}
        onSimulateDrop={() => live.simulateNetworkDrop(6)}
      />
    </div>
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}
