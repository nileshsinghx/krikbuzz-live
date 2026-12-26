import { Trophy } from 'lucide-react';
import type { LeaderboardEntry } from '../types';

interface LeaderboardPanelProps {
  entries: LeaderboardEntry[];
  currentUserId?: string;
}

export function LeaderboardPanel({ entries, currentUserId }: LeaderboardPanelProps) {
  return (
    <section aria-label="Prediction leaderboard" className="rounded-2xl border border-white/10 bg-[#0c1a15] p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-amber-400" />
          <h3 className="text-sm font-bold text-white">Live Leaderboard</h3>
        </div>
        <span className="text-[11px] text-slate-400 tabular-nums">{entries.length} player{entries.length === 1 ? '' : 's'}</span>
      </div>

      {entries.length === 0 ? (
        <p className="mt-4 rounded-xl bg-black/25 px-3 py-5 text-center text-xs text-slate-400">
          No predictions scored yet. Predict the next over to claim #1!
        </p>
      ) : (
        <ol className="mt-3 space-y-1.5">
          {entries.slice(0, 15).map((entry) => {
            const isMe = entry.userId === currentUserId;
            return (
              <li
                key={entry.userId}
                className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                  isMe
                    ? 'border-emerald-500/40 bg-emerald-500/10'
                    : 'border-white/5 bg-black/25'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-extrabold tabular-nums ${
                      entry.rank === 1
                        ? 'bg-amber-400 text-slate-950'
                        : entry.rank === 2
                          ? 'bg-slate-300 text-slate-950'
                          : entry.rank === 3
                            ? 'bg-amber-700 text-white'
                            : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {entry.rank}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-white">
                      {entry.name} {isMe && <span className="text-[10px] text-emerald-300">(you)</span>}
                    </p>
                    <p className="text-[10px] text-slate-400 tabular-nums">
                      {entry.exactHits} exact · {entry.closeHits} close · {entry.totalPredictions} picks
                    </p>
                  </div>
                </div>
                <span className="shrink-0 font-[family-name:var(--font-display)] text-base font-bold text-emerald-300 tabular-nums">
                  {entry.points} <span className="text-[10px] font-medium text-slate-400">pts</span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
