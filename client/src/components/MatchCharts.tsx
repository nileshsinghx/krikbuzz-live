import { Activity, Flame, TrendingUp, Users } from 'lucide-react';
import type { MatchDetail } from '../types';

interface MatchChartsProps {
  match: MatchDetail;
}

export function MatchCharts({ match }: MatchChartsProps) {
  const { oversPerInnings, overTotals, partnership, phaseStats } = match;
  const oversAxis = Array.from({ length: oversPerInnings }, (_, i) => i + 1);

  const inn1Overs = overTotals.filter((o) => o.innings === 1);
  const inn2Overs = overTotals.filter((o) => o.innings === 2);
  const activeOvers = match.innings === 2 ? inn2Overs : inn1Overs;

  // Manhattan chart dimensions
  const mMaxRuns = Math.max(12, ...overTotals.map((o) => o.runs));
  const mW = 360;
  const mH = 140;
  const mPadL = 26;
  const mPadB = 22;
  const mPadT = 14;
  const mPlotW = mW - mPadL - 10;
  const mPlotH = mH - mPadB - mPadT;
  const slotW = mPlotW / Math.max(1, oversPerInnings);

  // Worm chart cumulative points
  const buildWorm = (list: typeof inn1Overs) => {
    let cum = 0;
    const pts: Array<{ over: number; runs: number; wickets: number }> = [{ over: 0, runs: 0, wickets: 0 }];
    for (const ov of oversAxis) {
      const found = list.find((o) => o.over === ov);
      if (!found) break;
      cum += found.runs;
      pts.push({ over: ov, runs: cum, wickets: found.wickets });
    }
    return pts;
  };
  const worm1 = buildWorm(inn1Overs);
  const worm2 = buildWorm(inn2Overs);
  const wMaxRuns = Math.max(
    20,
    ...worm1.map((p) => p.runs),
    ...worm2.map((p) => p.runs)
  );

  const wx = (ov: number) => mPadL + (ov / Math.max(1, oversPerInnings)) * mPlotW;
  const wy = (runs: number) => mPadT + mPlotH - (runs / wMaxRuns) * mPlotH;
  const toPath = (pts: Array<{ over: number; runs: number }>) =>
    pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${wx(p.over).toFixed(1)},${wy(p.runs).toFixed(1)}`).join(' ');

  return (
    <div className="space-y-4">
      {/* Phase & Partnership KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-[#0c1a15] p-3">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <Users className="h-3.5 w-3.5 text-emerald-400" /> Partnership
          </div>
          <p className="mt-1 font-[family-name:var(--font-display)] text-2xl font-bold text-white tabular-nums">
            {partnership.runs} <span className="text-xs font-normal text-slate-400">({partnership.balls})</span>
          </p>
          <p className="text-[10px] text-slate-400 tabular-nums">
            {partnership.fours} fours · {partnership.sixes} sixes
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0c1a15] p-3">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <Flame className="h-3.5 w-3.5 text-amber-400" /> Boundaries
          </div>
          <p className="mt-1 font-[family-name:var(--font-display)] text-2xl font-bold text-amber-300 tabular-nums">
            {phaseStats.fours + phaseStats.sixes}
          </p>
          <p className="text-[10px] text-slate-400 tabular-nums">
            {phaseStats.fours}×4s · {phaseStats.sixes}×6s ({phaseStats.boundaryPct}%)
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0c1a15] p-3">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <Activity className="h-3.5 w-3.5 text-sky-400" /> Dot Balls
          </div>
          <p className="mt-1 font-[family-name:var(--font-display)] text-2xl font-bold text-sky-300 tabular-nums">
            {phaseStats.dotPct}%
          </p>
          <p className="text-[10px] text-slate-400 tabular-nums">
            {phaseStats.dots} dot deliveries
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#0c1a15] p-3">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-400" /> Win Edge
          </div>
          <p className="mt-1 font-[family-name:var(--font-display)] text-2xl font-bold text-emerald-300 tabular-nums">
            {match.winProbability.battingTeamPct}%
          </p>
          <p className="truncate text-[10px] text-slate-400">{match.battingTeam}</p>
        </div>
      </div>

      {/* Dual Chart Grid: Manhattan + Worm */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {/* Manhattan Chart */}
        <section aria-label="Manhattan chart runs per over" className="rounded-2xl border border-white/10 bg-[#0c1a15] p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white">Manhattan · Runs / Over</h3>
            <div className="flex items-center gap-2 text-[10px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <i className="h-2 w-2 rounded-sm bg-sky-400" /> 0–5
              </span>
              <span className="inline-flex items-center gap-1">
                <i className="h-2 w-2 rounded-sm bg-emerald-400" /> 6–10
              </span>
              <span className="inline-flex items-center gap-1">
                <i className="h-2 w-2 rounded-sm bg-amber-400" /> 11+
              </span>
            </div>
          </div>

          <svg viewBox={`0 0 ${mW} ${mH}`} className="mt-3 w-full" role="img" aria-label="Runs scored per over">
            {[0, 0.5, 1].map((t) => {
              const y = mPadT + mPlotH * (1 - t);
              return (
                <g key={t}>
                  <line x1={mPadL} y1={y} x2={mW - 8} y2={y} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
                  <text x={mPadL - 5} y={y + 3} textAnchor="end" fontSize="9" fill="#94a3b8">
                    {Math.round(mMaxRuns * t)}
                  </text>
                </g>
              );
            })}
            {oversAxis.map((ov, idx) => {
              const data = activeOvers.find((o) => o.over === ov);
              const barW = Math.min(28, slotW * 0.58);
              const x = mPadL + idx * slotW + (slotW - barW) / 2;
              const h = data ? (data.runs / mMaxRuns) * mPlotH : 2;
              const y = mPadT + mPlotH - h;
              const fill = !data
                ? 'rgba(255,255,255,0.06)'
                : data.bucket === '11+'
                  ? '#f59e0b'
                  : data.bucket === '6-10'
                    ? '#10b981'
                    : '#38bdf8';

              return (
                <g key={ov}>
                  <rect x={x} y={y} width={barW} height={Math.max(2, h)} rx="4" fill={fill}>
                    <title>
                      {data
                        ? `Over ${ov}: ${data.runs} runs, ${data.wickets} wicket(s) [${data.bucket}]`
                        : `Over ${ov}: not started`}
                    </title>
                  </rect>
                  {data && (
                    <text
                      x={x + barW / 2}
                      y={y - 4}
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="700"
                      fill="#e2e8f0"
                    >
                      {data.runs}
                    </text>
                  )}
                  {data && data.wickets > 0 && (
                    <circle cx={x + barW / 2} cy={mPadT + mPlotH - 5} r="4" fill="#ef4444" stroke="#0c1a15" strokeWidth="1.5">
                      <title>{data.wickets} wicket(s) in over {ov}</title>
                    </circle>
                  )}
                  <text
                    x={x + barW / 2}
                    y={mH - 6}
                    textAnchor="middle"
                    fontSize="9"
                    fill="#94a3b8"
                  >
                    Ov {ov}
                  </text>
                </g>
              );
            })}
          </svg>
        </section>

        {/* Worm Chart */}
        <section aria-label="Worm chart cumulative score" className="rounded-2xl border border-white/10 bg-[#0c1a15] p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white">Worm · Run Progression</h3>
            <div className="flex items-center gap-2.5 text-[10px] text-slate-300">
              <span className="inline-flex items-center gap-1">
                <i className="h-2 w-2 rounded-full bg-emerald-400" /> {match.teamA.shortName}
              </span>
              {worm2.length > 1 && (
                <span className="inline-flex items-center gap-1">
                  <i className="h-2 w-2 rounded-full bg-amber-400" /> {match.teamB.shortName}
                </span>
              )}
            </div>
          </div>

          <svg viewBox={`0 0 ${mW} ${mH}`} className="mt-3 w-full" role="img" aria-label="Cumulative runs comparison">
            {[0, 0.5, 1].map((t) => {
              const y = mPadT + mPlotH * (1 - t);
              return (
                <g key={t}>
                  <line x1={mPadL} y1={y} x2={mW - 8} y2={y} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
                  <text x={mPadL - 5} y={y + 3} textAnchor="end" fontSize="9" fill="#94a3b8">
                    {Math.round(wMaxRuns * t)}
                  </text>
                </g>
              );
            })}
            {[0, ...oversAxis].map((ov) => (
              <text key={ov} x={wx(ov)} y={mH - 6} textAnchor="middle" fontSize="9" fill="#94a3b8">
                {ov}
              </text>
            ))}
            {worm1.length > 1 && (
              <>
                <path d={toPath(worm1)} fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                {worm1.slice(1).map((p) => (
                  <g key={`1-${p.over}`}>
                    <circle cx={wx(p.over)} cy={wy(p.runs)} r={p.wickets > 0 ? 4.5 : 3} fill={p.wickets > 0 ? '#ef4444' : '#10b981'} stroke="#0c1a15" strokeWidth="1.5">
                      <title>{match.teamA.shortName} after Ov {p.over}: {p.runs} runs</title>
                    </circle>
                  </g>
                ))}
              </>
            )}
            {worm2.length > 1 && (
              <>
                <path d={toPath(worm2)} fill="none" stroke="#f59e0b" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                {worm2.slice(1).map((p) => (
                  <g key={`2-${p.over}`}>
                    <circle cx={wx(p.over)} cy={wy(p.runs)} r={p.wickets > 0 ? 4.5 : 3} fill={p.wickets > 0 ? '#ef4444' : '#f59e0b'} stroke="#0c1a15" strokeWidth="1.5">
                      <title>{match.teamB.shortName} after Ov {p.over}: {p.runs} runs</title>
                    </circle>
                  </g>
                ))}
              </>
            )}
          </svg>
        </section>
      </div>
    </div>
  );
}
