import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Lock, Target, AlertCircle } from 'lucide-react';
import { api, ApiError } from '../api';
import type {
  MatchDetail,
  PredictionBucket,
  PredictionDistribution,
  PredictionRecord,
  UserPublic,
} from '../types';

interface PredictionsPanelProps {
  match: MatchDetail;
  user: UserPublic | null;
  distribution: PredictionDistribution | null;
  onOpenAuth: () => void;
  onPredictionSaved: () => void;
}

const BUCKETS: Array<{ value: PredictionBucket; label: string; desc: string }> = [
  { value: '0-5', label: '0–5 runs', desc: 'Tight over / wicket' },
  { value: '6-10', label: '6–10 runs', desc: 'Balanced over' },
  { value: '11+', label: '11+ runs', desc: 'Big hitting over' },
];

export function PredictionsPanel({
  match,
  user,
  distribution,
  onOpenAuth,
  onPredictionSaved,
}: PredictionsPanelProps) {
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>('6-10');
  const [myPredictions, setMyPredictions] = useState<PredictionRecord[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadMine = useCallback(async () => {
    if (!user) {
      setMyPredictions([]);
      return;
    }
    try {
      const res = await api.getMyPredictions(match.id);
      setMyPredictions(res.predictions);
    } catch {
      // ignore transient error
    }
  }, [match.id, user]);

  useEffect(() => {
    void loadMine();
  }, [loadMine, match.lastSeq]);

  const targetOver = match.nextPredictableOver;
  const alreadyPredicted =
    targetOver !== null &&
    myPredictions.some(
      (p) => p.round === match.round && p.innings === match.innings && p.over === targetOver
    );

  const handleSubmit = async () => {
    if (!user) {
      onOpenAuth();
      return;
    }
    if (!targetOver) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await api.submitPrediction(match.id, match.innings, targetOver, selectedBucket);
      setFeedback({
        type: 'ok',
        text: `Locked in "${selectedBucket}" for Over ${targetOver}!`,
      });
      await loadMine();
      onPredictionSaved();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Could not save prediction.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section aria-label="Over predictions" className="rounded-2xl border border-white/10 bg-[#0c1a15] p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Target className="h-4 w-4 text-emerald-400" />
          <h3 className="text-sm font-bold text-white">Predict Next Over</h3>
        </div>
        <span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] font-medium text-slate-300">
          10 pts exact · 3 pts close
        </span>
      </div>

      {targetOver ? (
        <div className="mt-3">
          <p className="text-xs text-slate-300">
            Innings <strong className="text-white">{match.innings}</strong> · Predict runs in{' '}
            <strong className="text-emerald-300">Over {targetOver}</strong> before its first ball is bowled.
          </p>

          <div className="mt-3 grid grid-cols-3 gap-2">
            {BUCKETS.map((b) => {
              const active = selectedBucket === b.value;
              return (
                <button
                  key={b.value}
                  type="button"
                  disabled={alreadyPredicted}
                  onClick={() => setSelectedBucket(b.value)}
                  className={`rounded-xl border p-2.5 text-center transition disabled:opacity-60 ${
                    active
                      ? 'border-emerald-400 bg-emerald-500/20 text-white shadow-sm shadow-emerald-900/50'
                      : 'border-white/10 bg-black/25 text-slate-300 hover:border-white/25'
                  }`}
                >
                  <div className="text-sm font-extrabold tabular-nums">{b.label}</div>
                  <div className="mt-0.5 text-[10px] text-slate-400">{b.desc}</div>
                </button>
              );
            })}
          </div>

          {alreadyPredicted ? (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              Prediction submitted for Over {targetOver}. Scored when the over completes!
            </div>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit}
              className="mt-3 w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              {user
                ? submitting
                  ? 'Locking in...'
                  : `Lock Prediction for Over ${targetOver}`
                : 'Sign in to Predict'}
            </button>
          )}
        </div>
      ) : (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-white/10 bg-black/25 px-3 py-3 text-xs text-slate-300">
          <Lock className="h-4 w-4 shrink-0 text-amber-400" />
          All overs in this innings have started or match is between rounds. Next prediction window opens automatically!
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`mt-2.5 flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs ${
            feedback.type === 'ok'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-200'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          ) : (
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Live Crowd Poll Distribution */}
      {targetOver && distribution && distribution.over === targetOver && (
        <div className="mt-3 rounded-xl border border-white/10 bg-black/25 p-3">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <span>Crowd Poll · Over {targetOver}</span>
            <span className="tabular-nums">{distribution.total} vote{distribution.total === 1 ? '' : 's'}</span>
          </div>
          <div className="mt-2 space-y-1.5">
            {BUCKETS.map((b) => {
              const count = distribution.counts[b.value] || 0;
              const pct = distribution.total > 0 ? Math.round((count / distribution.total) * 100) : 0;
              return (
                <div key={b.value} className="space-y-0.5 text-[11px]">
                  <div className="flex items-center justify-between tabular-nums">
                    <span className="font-medium text-slate-200">{b.label}</span>
                    <span className="text-slate-400">{pct}% ({count})</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        b.value === '11+'
                          ? 'bg-amber-400'
                          : b.value === '6-10'
                            ? 'bg-emerald-400'
                            : 'bg-sky-400'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Over History */}
      {user && myPredictions.length > 0 && (
        <div className="mt-4 border-t border-white/10 pt-3">
          <h4 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Your Recent Picks
          </h4>
          <ul className="mt-2 space-y-1.5">
            {myPredictions.slice(0, 6).map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between rounded-lg bg-black/25 px-2.5 py-1.5 text-xs"
              >
                <span className="text-slate-200 tabular-nums">
                  Inn {p.innings} · Over {p.over} → <strong>{p.bucket}</strong>
                </span>
                {p.status === 'pending' ? (
                  <span className="text-[10px] font-medium text-amber-300">Pending</span>
                ) : (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                      p.pointsAwarded === 10
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : p.pointsAwarded === 3
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-white/10 text-slate-400'
                    }`}
                  >
                    {p.actualRuns} runs · +{p.pointsAwarded} pts
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
