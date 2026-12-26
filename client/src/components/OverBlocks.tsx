import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { BallEvent } from '../types';

interface OverBlocksProps {
  balls: BallEvent[];
  round: number;
  innings: number;
}

function chipColor(label: string, isWicket: boolean): string {
  if (isWicket || label === 'W') return 'bg-rose-500 text-white';
  if (label === '6') return 'bg-amber-400 text-slate-950';
  if (label === '4') return 'bg-emerald-500 text-slate-950';
  if (label.startsWith('WD') || label.startsWith('NB')) return 'bg-sky-500/25 text-sky-300 ring-1 ring-sky-400/40';
  if (label === '0') return 'bg-white/10 text-slate-400';
  return 'bg-white/15 text-slate-100';
}

export function OverBlocks({ balls, round, innings }: OverBlocksProps) {
  const [expandedOver, setExpandedOver] = useState<number | null>(null);

  const relevant = balls
    .filter((b) => b.round === round && b.innings === innings)
    .sort((a, b) => a.seq - b.seq);

  if (relevant.length === 0) return null;

  const grouped = new Map<number, BallEvent[]>();
  for (const b of relevant) {
    const arr = grouped.get(b.over) || [];
    arr.push(b);
    grouped.set(b.over, arr);
  }

  const overs = Array.from(grouped.entries()).sort((a, b) => b[0] - a[0]);

  return (
    <section aria-label="Over by over pictorial breakdown" className="rounded-2xl border border-white/10 bg-[#0c1a15] p-3.5">
      <div className="mb-2.5 flex items-center justify-between">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
          Over-by-Over Blocks
        </h3>
        <span className="text-[10px] text-slate-500">Tap an over to inspect</span>
      </div>

      <div className="thin-scroll flex gap-2 overflow-x-auto pb-1">
        {overs.map(([overNum, overBalls]) => {
          const runs = overBalls.reduce((sum, b) => sum + b.runs, 0);
          const wickets = overBalls.filter((b) => b.isWicket).length;
          const bucket = runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+';
          const bucketStyle =
            bucket === '11+'
              ? 'border-amber-400/35 bg-amber-500/10 text-amber-300'
              : bucket === '6-10'
                ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-300'
                : 'border-sky-400/35 bg-sky-500/10 text-sky-300';
          const isOpen = expandedOver === overNum;

          return (
            <button
              key={overNum}
              type="button"
              onClick={() => setExpandedOver(isOpen ? null : overNum)}
              className={`flex min-w-[152px] shrink-0 flex-col rounded-xl border p-2.5 text-left transition ${
                isOpen
                  ? 'border-emerald-400/60 bg-emerald-500/10'
                  : 'border-white/10 bg-black/25 hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-white tabular-nums">
                  OV {overNum}
                </span>
                <span className={`rounded border px-1.5 py-0.5 text-[9px] font-bold tabular-nums ${bucketStyle}`}>
                  {runs}R{wickets > 0 ? ` · ${wickets}W` : ''} · {bucket}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {overBalls.map((b) => (
                  <span
                    key={b.seq}
                    className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-[9px] font-extrabold tabular-nums ${chipColor(b.label, b.isWicket)}`}
                  >
                    {b.label}
                  </span>
                ))}
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[9px] text-slate-400">
                <span className="truncate">{overBalls[0]?.bowler}</span>
                {isOpen ? <ChevronUp className="h-3 w-3 shrink-0" /> : <ChevronDown className="h-3 w-3 shrink-0" />}
              </div>
            </button>
          );
        })}
      </div>

      {expandedOver !== null && grouped.has(expandedOver) && (
        <div className="animate-ball-pop mt-2.5 rounded-xl border border-emerald-500/25 bg-black/30 p-3 text-xs">
          <div className="mb-1.5 flex items-center justify-between font-semibold text-emerald-300">
            <span>Over {expandedOver} Detail · Bowled by {grouped.get(expandedOver)![0]?.bowler}</span>
            <span className="tabular-nums text-slate-300">
              {grouped.get(expandedOver)!.reduce((s, b) => s + b.runs, 0)} runs
            </span>
          </div>
          <ul className="space-y-1 text-[11px] text-slate-300">
            {grouped.get(expandedOver)!.map((b) => (
              <li key={b.seq} className="flex items-center justify-between gap-2">
                <span className="truncate">
                  <strong className="text-slate-100 tabular-nums">
                    {b.over - 1}.{b.isLegal ? b.ballInOver : 'ex'}
                  </strong>{' '}
                  {b.batter} — {b.commentary || b.label}
                </span>
                <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold ${chipColor(b.label, b.isWicket)}`}>
                  {b.label}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
