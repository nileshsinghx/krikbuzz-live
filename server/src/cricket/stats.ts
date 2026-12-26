import type {
  BallEvent,
  BatterStat,
  BowlerStat,
  FallOfWicket,
  PartnershipStat,
  PredictionBucket,
  ScoreSnapshot,
  WinProbability,
} from '../../../shared/types.js';

export const BUCKET_ORDER: PredictionBucket[] = ['0-5', '6-10', '11+'];

export function formatOvers(legalBalls: number): string {
  const completedOvers = Math.floor(legalBalls / 6);
  const balls = legalBalls % 6;
  return `${completedOvers}.${balls}`;
}

export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs * 6) / legalBalls).toFixed(2));
}

export function getBucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predicted: PredictionBucket, actualRuns: number): {
  actualBucket: PredictionBucket;
  points: number;
  outcome: 'exact' | 'close' | 'miss';
} {
  const actualBucket = getBucketForRuns(actualRuns);
  const pIdx = BUCKET_ORDER.indexOf(predicted);
  const aIdx = BUCKET_ORDER.indexOf(actualBucket);
  const diff = Math.abs(pIdx - aIdx);
  if (diff === 0) return { actualBucket, points: 10, outcome: 'exact' };
  if (diff === 1) return { actualBucket, points: 3, outcome: 'close' };
  return { actualBucket, points: 0, outcome: 'miss' };
}

export function computeScoreSnapshot(
  inningsBalls: Pick<BallEvent, 'runs' | 'isWicket' | 'isLegal'>[],
  oversPerInnings: number,
  target: number | null
): ScoreSnapshot {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  for (const ball of inningsBalls) {
    runs += ball.runs;
    if (ball.isWicket) wickets += 1;
    if (ball.isLegal) legalBalls += 1;
  }
  const totalLegalBalls = oversPerInnings * 6;
  const ballsRemaining = Math.max(0, totalLegalBalls - legalBalls);
  let requiredRunRate: number | null = null;
  if (target !== null) {
    const runsNeeded = target - runs;
    if (runsNeeded <= 0) {
      requiredRunRate = 0;
    } else if (ballsRemaining > 0) {
      requiredRunRate = Number(((runsNeeded * 6) / ballsRemaining).toFixed(2));
    } else {
      requiredRunRate = null;
    }
  }
  return {
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(runs, legalBalls),
    target,
    requiredRunRate,
    ballsRemaining,
  };
}

export interface ComputedInningsStats {
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  batters: BatterStat[];
  bowlers: BowlerStat[];
  fallOfWickets: FallOfWicket[];
  extras: { total: number; wides: number; noBalls: number; byes: number; legByes: number };
  overTotals: { over: number; runs: number; wickets: number; legalBalls: number; bucket: PredictionBucket; completed: boolean }[];
  fours: number;
  sixes: number;
  dots: number;
}

export function computeInningsStats(balls: BallEvent[]): ComputedInningsStats {
  const batterMap = new Map<string, BatterStat>();
  const bowlerMap = new Map<string, BowlerStat>();
  const overMap = new Map<number, { over: number; runs: number; wickets: number; legalBalls: number }>();
  const fallOfWickets: FallOfWicket[] = [];
  const extras = { total: 0, wides: 0, noBalls: 0, byes: 0, legByes: 0 };

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let fours = 0;
  let sixes = 0;
  let dots = 0;

  const ensureBatter = (name: string): BatterStat => {
    let entry = batterMap.get(name);
    if (!entry) {
      entry = { name, runs: 0, balls: 0, fours: 0, sixes: 0, strikeRate: 0, out: false, dismissal: null };
      batterMap.set(name, entry);
    }
    return entry;
  };

  const ensureBowler = (name: string): BowlerStat => {
    let entry = bowlerMap.get(name);
    if (!entry) {
      entry = { name, legalBalls: 0, overs: '0.0', runsConceded: 0, wickets: 0, wides: 0, noBalls: 0, economy: 0 };
      bowlerMap.set(name, entry);
    }
    return entry;
  };

  for (const ball of balls) {
    runs += ball.runs;
    if (ball.isLegal) legalBalls += 1;

    const batter = ensureBatter(ball.batter);
    // Wides do not count as a ball faced by the batter
    if (ball.extraType !== 'wide') {
      batter.balls += 1;
    }
    batter.runs += ball.batRuns;
    if (ball.batRuns === 4) {
      batter.fours += 1;
      fours += 1;
    } else if (ball.batRuns === 6) {
      batter.sixes += 1;
      sixes += 1;
    }
    if (ball.runs === 0 && ball.isLegal && !ball.isWicket) {
      dots += 1;
    }

    const bowler = ensureBowler(ball.bowler);
    if (ball.isLegal) bowler.legalBalls += 1;
    // Byes and legbyes do not count against bowler runs conceded
    if (ball.extraType === 'bye' || ball.extraType === 'legbye') {
      bowler.runsConceded += ball.batRuns;
    } else {
      bowler.runsConceded += ball.runs;
    }
    if (ball.extraType === 'wide') {
      extras.wides += ball.extras;
      extras.total += ball.extras;
      bowler.wides += 1;
    } else if (ball.extraType === 'noball') {
      extras.noBalls += ball.extras;
      extras.total += ball.extras;
      bowler.noBalls += 1;
    } else if (ball.extraType === 'bye') {
      extras.byes += ball.extras;
      extras.total += ball.extras;
    } else if (ball.extraType === 'legbye') {
      extras.legByes += ball.extras;
      extras.total += ball.extras;
    }

    if (ball.isWicket) {
      wickets += 1;
      const outName = ball.dismissedBatter || ball.batter;
      const outBatter = ensureBatter(outName);
      outBatter.out = true;
      if (ball.wicketType === 'runout') {
        outBatter.dismissal = 'run out';
      } else if (ball.wicketType === 'caught') {
        outBatter.dismissal = `c & b ${ball.bowler}`;
        bowler.wickets += 1;
      } else if (ball.wicketType === 'bowled') {
        outBatter.dismissal = `b ${ball.bowler}`;
        bowler.wickets += 1;
      } else if (ball.wicketType === 'lbw') {
        outBatter.dismissal = `lbw b ${ball.bowler}`;
        bowler.wickets += 1;
      } else if (ball.wicketType === 'stumped') {
        outBatter.dismissal = `st b ${ball.bowler}`;
        bowler.wickets += 1;
      } else {
        outBatter.dismissal = `out b ${ball.bowler}`;
        bowler.wickets += 1;
      }

      fallOfWickets.push({
        wicketNumber: wickets,
        batter: outName,
        score: runs,
        overs: formatOvers(legalBalls),
        bowler: ball.bowler,
        type: ball.wicketType,
      });
    }

    let overEntry = overMap.get(ball.over);
    if (!overEntry) {
      overEntry = { over: ball.over, runs: 0, wickets: 0, legalBalls: 0 };
      overMap.set(ball.over, overEntry);
    }
    overEntry.runs += ball.runs;
    if (ball.isWicket) overEntry.wickets += 1;
    if (ball.isLegal) overEntry.legalBalls += 1;
  }

  const batters = Array.from(batterMap.values()).map((b) => ({
    ...b,
    strikeRate: b.balls > 0 ? Number(((b.runs * 100) / b.balls).toFixed(1)) : 0,
  }));

  const bowlers = Array.from(bowlerMap.values()).map((bw) => ({
    ...bw,
    overs: formatOvers(bw.legalBalls),
    economy: bw.legalBalls > 0 ? Number(((bw.runsConceded * 6) / bw.legalBalls).toFixed(2)) : 0,
  }));

  const overTotals = Array.from(overMap.values())
    .sort((a, b) => a.over - b.over)
    .map((o) => ({
      ...o,
      bucket: getBucketForRuns(o.runs),
      completed: o.legalBalls >= 6,
    }));

  return {
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(runs, legalBalls),
    batters,
    bowlers,
    fallOfWickets,
    extras,
    overTotals,
    fours,
    sixes,
    dots,
  };
}

/**
 * Computes current unbroken partnership stats from ball list.
 */
export function computeCurrentPartnership(balls: BallEvent[]): PartnershipStat {
  let runs = 0;
  let legalOrFaced = 0;
  let fours = 0;
  let sixes = 0;
  const batters = new Set<string>();

  for (let i = balls.length - 1; i >= 0; i--) {
    const b = balls[i];
    if (b.isWicket) break;
    runs += b.runs;
    if (b.extraType !== 'wide') legalOrFaced += 1;
    if (b.batRuns === 4) fours += 1;
    if (b.batRuns === 6) sixes += 1;
    batters.add(b.batter);
    batters.add(b.nonStriker);
  }

  return {
    runs,
    balls: legalOrFaced,
    fours,
    sixes,
    batters: Array.from(batters),
  };
}

/**
 * Deterministic real-time win probability estimate grounded in match state.
 */
export function computeWinProbability(
  score: ScoreSnapshot,
  innings: 1 | 2,
  oversPerInnings: number
): WinProbability {
  const clamp = (v: number) => Math.max(2, Math.min(98, Math.round(v)));
  const wicketsInHand = Math.max(0, 10 - score.wickets);

  if (innings === 2 && score.target !== null) {
    const needed = score.target - score.runs;
    if (needed <= 0) {
      return { battingTeamPct: 100, bowlingTeamPct: 0, reason: 'Target chased' };
    }
    if (score.wickets >= 10 || score.ballsRemaining <= 0) {
      return { battingTeamPct: 0, bowlingTeamPct: 100, reason: 'Defended target' };
    }
    const rrr = score.requiredRunRate ?? 15;
    const parRate = 9.5;
    // Higher wickets in hand + lower RRR favors chasing team
    const rrrEdge = (parRate - rrr) * 5.2;
    const wicketEdge = (wicketsInHand - 6) * 6.5;
    const raw = 50 + rrrEdge + wicketEdge;
    const battingTeamPct = clamp(raw);
    return {
      battingTeamPct,
      bowlingTeamPct: 100 - battingTeamPct,
      reason: `Need ${needed} in ${score.ballsRemaining}b (RRR ${rrr.toFixed(1)})`,
    };
  }

  // 1st innings: compare current pace & wickets against T20 blitz par (10 rpo)
  if (score.legalBalls === 0) {
    return { battingTeamPct: 50, bowlingTeamPct: 50, reason: 'Match starting' };
  }
  const parTotal = oversPerInnings * 10;
  const projected = score.runRate * oversPerInnings;
  const paceEdge = ((projected - parTotal) / Math.max(10, parTotal)) * 42;
  const wicketPenalty = (score.wickets / Math.max(1, score.legalBalls / 6)) * -7;
  const raw = 50 + paceEdge + wicketPenalty;
  const battingTeamPct = clamp(raw);
  return {
    battingTeamPct,
    bowlingTeamPct: 100 - battingTeamPct,
    reason: `Proj ${Math.round(projected)} vs par ${parTotal}`,
  };
}
