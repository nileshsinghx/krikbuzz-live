import { Eye, Flame, MapPin, Trophy } from 'lucide-react';
import type { BallEvent, MatchDetail } from '../types';

interface ScoreboardProps {
  match: MatchDetail;
  recentBalls: BallEvent[];
  liveViewers: number;
}

function ballBadgeClass(label: string, isWicket: boolean): string {
  if (isWicket || label === 'W') {
    return 'bg-rose-500 text-white border-rose-400/60 shadow-sm shadow-rose-900/50';
  }
  if (label === '6') {
    return 'bg-amber-400 text-slate-950 border-amber-300/80 shadow-sm shadow-amber-900/50';
  }
  if (label === '4') {
    return 'bg-emerald-500 text-slate-950 border-emerald-300/70';
  }
  if (label.startsWith('WD') || label.startsWith('NB')) {
    return 'bg-sky-500/20 text-sky-300 border-sky-400/40';
  }
  if (label === '0') {
    return 'bg-white/5 text-slate-400 border-white/10';
  }
  return 'bg-white/10 text-slate-100 border-white/15';
}

export function Scoreboard({ match, recentBalls, liveViewers }: ScoreboardProps) {
  const { score } = match;
  const currentRoundBalls = recentBalls
    .filter((b) => b.round === match.round && b.innings === match.innings)
    .slice(0, 12)
    .reverse();

  const striker = match.batters.find((b) => b.name === match.currentStriker && !b.out) ||
    match.batters.find((b) => !b.out);
  const nonStriker = match.batters.find(
    (b) => b.name === match.currentNonStriker && !b.out && b.name !== striker?.name
  ) || match.batters.find((b) => !b.out && b.name !== striker?.name);
  const bowler = match.bowlers.find((bw) => bw.name === match.currentBowler) ||
    match.bowlers[match.bowlers.length - 1];

  const needed = score.target !== null ? Math.max(0, score.target - score.runs) : null;
  const progressPct = Math.min(100, (score.legalBalls / (match.oversPerInnings * 6)) * 100);

  return (
    <section
      aria-label="Live scoreboard"
      className="relative overflow-hidden rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-[#0e2219] via-[#0b1914] to-[#08130f] p-4 shadow-2xl shadow-black/40 sm:p-5"
    >
      {/* Subtle stadium light glow */}
      <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-emerald-500/10 blur-3xl" />

      {/* Match Header */}
      <div className="relative flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
            <Flame className="h-3 w-3" />
            {match.format} · Rd {match.round}
          </span>
          <span className="flex min-w-0 items-center gap-1 truncate text-slate-400">
            <MapPin className="h-3 w-3 shrink-0" />
            <span className="truncate">{match.venue}</span>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span
            className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-rose-300 tabular-nums"
            aria-label={`${liveViewers} fans watching live`}
          >
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" />
            <Eye className="h-3 w-3" />
            {liveViewers} live
          </span>
          <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
            {match.status === 'innings_break'
              ? 'Innings Break'
              : match.status === 'completed'
                ? 'Match Complete'
                : match.paused
                  ? 'Paused'
                  : `${match.innings === 1 ? '1st' : '2nd'} Innings`}
          </span>
        </div>
      </div>

      {/* Main Score Display */}
      <div className="relative mt-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[10px] font-extrabold text-white shadow"
              style={{
                backgroundColor:
                  match.battingTeam === match.teamA.name ? match.teamA.color : match.teamB.color,
              }}
            >
              {match.battingTeam === match.teamA.name ? match.teamA.shortName : match.teamB.shortName}
            </span>
            <h2 className="text-lg font-bold text-white sm:text-xl">{match.battingTeam}</h2>
            <span className="text-xs text-slate-400">vs {match.bowlingTeam}</span>
          </div>

          <div className="mt-2 flex items-baseline gap-3" aria-live="polite" aria-atomic="true">
            <span className="font-[family-name:var(--font-display)] text-5xl font-bold tracking-tight text-white tabular-nums sm:text-6xl">
              {score.runs}/{score.wickets}
            </span>
            <div className="flex flex-col">
              <span className="text-lg font-semibold text-emerald-300 tabular-nums">
                ({score.overs} <span className="text-xs font-normal text-slate-400">/ {match.oversPerInnings} ov</span>)
              </span>
              <span className="text-xs text-slate-400 tabular-nums">
                CRR <strong className="text-slate-100">{score.runRate.toFixed(2)}</strong>
                {score.requiredRunRate !== null && (
                  <>
                    {' '}· RRR <strong className="text-amber-300">{score.requiredRunRate.toFixed(2)}</strong>
                  </>
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Chase / 1st Innings Summary Box */}
        <div className="flex flex-col items-start gap-1 sm:items-end">
          {match.resultText ? (
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-500/15 px-3 py-1.5 text-sm font-semibold text-amber-200">
              <Trophy className="h-4 w-4 text-amber-400" />
              {match.resultText}
            </div>
          ) : match.firstInningsScore ? (
            <div className="rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-left sm:text-right">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">
                1st Inn: {match.firstInningsScore.team} {match.firstInningsScore.runs}/{match.firstInningsScore.wickets} ({match.firstInningsScore.overs})
              </p>
              <p className="mt-0.5 text-sm font-semibold text-amber-300 tabular-nums">
                Need {needed} runs in {score.ballsRemaining} ball{score.ballsRemaining === 1 ? '' : 's'}
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-left sm:text-right">
              <p className="text-[11px] uppercase tracking-wider text-slate-400">Projected ({match.oversPerInnings} ov)</p>
              <p className="mt-0.5 text-sm font-semibold text-emerald-300 tabular-nums">
                {score.legalBalls > 0 ? Math.round(score.runRate * match.oversPerInnings) : '—'} runs
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Over Progress Bar */}
      <div className="relative mt-3.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-300 transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Live Win Probability Bar */}
      <div className="relative mt-3.5 rounded-xl border border-white/10 bg-black/25 px-3 py-2">
        <div className="flex items-center justify-between text-[11px] font-semibold tabular-nums">
          <span className="text-emerald-300">
            {match.battingTeam} {match.winProbability.battingTeamPct}%
          </span>
          <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
            Win Prob · {match.winProbability.reason}
          </span>
          <span className="text-amber-300">
            {match.winProbability.bowlingTeamPct}% {match.bowlingTeam}
          </span>
        </div>
        <div className="mt-1.5 flex h-2 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500"
            style={{ width: `${match.winProbability.battingTeamPct}%` }}
          />
          <div
            className="h-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all duration-500"
            style={{ width: `${match.winProbability.bowlingTeamPct}%` }}
          />
        </div>
      </div>

      {/* Crease Strip */}
      <div className="relative mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="rounded-xl border border-white/10 bg-black/25 p-2.5">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <span>Batters at crease</span>
            <span>R (B) · SR</span>
          </div>
          <div className="mt-1.5 space-y-1 text-xs">
            {striker ? (
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">
                  {striker.name} <span className="text-emerald-400">*</span>
                </span>
                <span className="tabular-nums text-slate-200">
                  <strong>{striker.runs}</strong> ({striker.balls}) · {striker.strikeRate}
                </span>
              </div>
            ) : (
              <div className="text-slate-500">Waiting for first delivery...</div>
            )}
            {nonStriker && (
              <div className="flex items-center justify-between text-slate-300">
                <span>{nonStriker.name}</span>
                <span className="tabular-nums">
                  {nonStriker.runs} ({nonStriker.balls}) · {nonStriker.strikeRate}
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-black/25 p-2.5">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <span>Current bowler</span>
            <span>W-R (Ov) · Econ</span>
          </div>
          <div className="mt-1.5 text-xs">
            {bowler ? (
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">{bowler.name}</span>
                <span className="tabular-nums text-slate-200">
                  <strong>{bowler.wickets}-{bowler.runsConceded}</strong> ({bowler.overs}) · {bowler.economy}
                </span>
              </div>
            ) : (
              <div className="text-slate-500">Waiting for first over...</div>
            )}
            <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
              Extras: {match.extras.total} (WD {match.extras.wides}, NB {match.extras.noBalls})
            </div>
          </div>
        </div>
      </div>

      {/* Recent Balls Ribbon */}
      <div className="relative mt-3.5 flex items-center gap-2">
        <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Recent
        </span>
        <div className="thin-scroll flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {currentRoundBalls.length === 0 ? (
            <span className="text-xs text-slate-500">No balls bowled yet</span>
          ) : (
            currentRoundBalls.map((ball) => (
              <span
                key={ball.seq}
                title={`#${ball.seq} Over ${ball.over}.${ball.ballInOver}: ${ball.batter} off ${ball.bowler}`}
                className={`inline-flex h-7 min-w-[28px] shrink-0 items-center justify-center rounded-full border px-1.5 text-[11px] font-bold tabular-nums ${ballBadgeClass(ball.label, ball.isWicket)}`}
              >
                {ball.label}
              </span>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
