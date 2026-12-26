import { Sparkles, Award } from 'lucide-react';
import type { BallEvent, InningsSummaryData } from '../types';

interface BallFeedProps {
  balls: BallEvent[];
  summaries: InningsSummaryData[];
  replayedSeqs?: Set<number>;
}

function pillClass(label: string, isWicket: boolean): string {
  if (isWicket || label === 'W') return 'bg-rose-500 text-white';
  if (label === '6') return 'bg-amber-400 text-slate-950';
  if (label === '4') return 'bg-emerald-500 text-slate-950';
  if (label.startsWith('WD') || label.startsWith('NB')) return 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/40';
  if (label === '0') return 'bg-white/10 text-slate-300';
  return 'bg-white/15 text-white';
}

export function BallFeed({ balls, summaries, replayedSeqs }: BallFeedProps) {
  return (
    <div className="space-y-3">
      {/* G2 Innings Summary Cards */}
      {summaries.length > 0 && (
        <div className="space-y-2">
          {summaries.map((s) => (
            <article
              key={`${s.round}-${s.innings}`}
              className="rounded-2xl border border-amber-400/25 bg-gradient-to-br from-amber-500/10 to-transparent p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                  <Award className="h-4 w-4" />
                  Innings {s.innings} Summary · {s.battingTeam} {s.runs}/{s.wickets} ({s.overs})
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                  <Sparkles className="h-2.5 w-2.5" /> AI Recap
                </span>
              </div>
              <p className="mt-1.5 text-sm text-slate-200">{s.summary}</p>
              <ul className="mt-2 space-y-1">
                {s.highlights.map((h, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs text-slate-300">
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                    <span>{h}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      )}

      {/* Ball-by-Ball Commentary */}
      <section aria-label="Ball by ball commentary" className="rounded-2xl border border-white/10 bg-[#0c1a15]">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <h3 className="text-sm font-bold text-white">Ball-by-Ball Feed</h3>
          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
            <Sparkles className="h-3 w-3" /> Grounded AI Commentary
          </span>
        </div>

        <div className="thin-scroll max-h-[540px] divide-y divide-white/5 overflow-y-auto">
          {balls.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-slate-400">
              Waiting for the next delivery...
            </div>
          ) : (
            balls.slice(0, 60).map((ball, idx) => (
              <article
                key={ball.seq}
                className={`flex gap-3 px-4 py-3 transition hover:bg-white/[0.03] ${idx === 0 ? 'animate-ball-pop bg-emerald-500/[0.04]' : ''}`}
              >
                <div className="flex w-11 shrink-0 flex-col items-center gap-1">
                  <span
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-full text-xs font-extrabold tabular-nums ${pillClass(ball.label, ball.isWicket)}`}
                  >
                    {ball.label}
                  </span>
                  <span className="text-[10px] font-medium text-slate-500 tabular-nums">
                    {ball.over - 1}.{ball.isLegal ? ball.ballInOver : 'ex'}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                    <span className="flex items-center gap-1.5 font-semibold text-slate-100">
                      <span>
                        {ball.bowler} <span className="font-normal text-slate-400">to</span> {ball.batter}
                      </span>
                      {replayedSeqs?.has(ball.seq) && (
                        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-sky-300 ring-1 ring-sky-400/40">
                          Replayed
                        </span>
                      )}
                    </span>
                    <span className="text-[10px] text-slate-500 tabular-nums">
                      #{ball.seq} · {ball.score.runs}/{ball.score.wickets}
                    </span>
                  </div>
                  <p className="mt-1 text-sm leading-snug text-slate-300">
                    {ball.commentary ? (
                      ball.commentary
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs italic text-slate-500">
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                        Generating commentary from ball data...
                      </span>
                    )}
                  </p>
                </div>
              </article>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
