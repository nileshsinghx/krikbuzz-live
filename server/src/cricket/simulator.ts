import type {
  BallEvent,
  ExtraType,
  WicketType,
} from '../../../shared/types.js';
import type { Repository } from '../db/queries.js';
import type { EventBus } from '../bus/index.js';
import { computeScoreSnapshot } from './stats.js';
import { generateBallCommentary } from '../ai/commentary.js';
import { generateInningsSummary } from '../ai/summary.js';
import { sendWicketPushNotifications } from '../notifications/push.js';
import { config } from '../config.js';

export type SimulateAction = 'ball' | 'four' | 'six' | 'wicket' | 'wide' | 'noball' | 'dot';

const INDIA_BATTERS = [
  'Rohit Sharma',
  'Shubman Gill',
  'Virat Kohli',
  'Suryakumar Yadav',
  'Hardik Pandya',
  'Rishabh Pant',
  'Ravindra Jadeja',
  'Axar Patel',
  'Kuldeep Yadav',
  'Jasprit Bumrah',
  'Arshdeep Singh',
];

const AUSTRALIA_BATTERS = [
  'Travis Head',
  'Mitchell Marsh',
  'David Warner',
  'Steve Smith',
  'Glenn Maxwell',
  'Marcus Stoinis',
  'Tim David',
  'Josh Inglis',
  'Pat Cummins',
  'Mitchell Starc',
  'Adam Zampa',
];

const INDIA_BOWLERS = [
  'Jasprit Bumrah',
  'Arshdeep Singh',
  'Hardik Pandya',
  'Kuldeep Yadav',
  'Axar Patel',
  'Ravindra Jadeja',
];

const AUSTRALIA_BOWLERS = [
  'Mitchell Starc',
  'Pat Cummins',
  'Josh Hazlewood',
  'Adam Zampa',
  'Glenn Maxwell',
  'Marcus Stoinis',
];

interface CreaseState {
  round: number;
  innings: 1 | 2;
  strikerIdx: number;
  nonStrikerIdx: number;
  nextBatterIdx: number;
  lastBowlerIdx: number;
  legalBalls: number;
  wickets: number;
}

export class MatchSimulator {
  private timer: NodeJS.Timeout | null = null;
  private crease: CreaseState | null = null;
  private busy = false;
  private transitionTimer: NodeJS.Timeout | null = null;

  constructor(
    private matchId: string,
    private repo: Repository,
    private bus: EventBus
  ) {}

  start(): void {
    if (this.timer) return;
    this.ensureCreaseState();
    this.timer = setInterval(() => {
      void this.tick();
    }, config.ballIntervalMs);
    console.log(
      `[Simulator] Started live feed for match "${this.matchId}" every ${config.ballIntervalMs}ms`
    );
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.transitionTimer) {
      clearTimeout(this.transitionTimer);
      this.transitionTimer = null;
    }
  }

  pause(): void {
    this.repo.updateMatchState(this.matchId, { paused: true });
    const summary = this.repo.getMatchSummary(this.matchId);
    if (summary) {
      void this.bus.publish(this.matchId, { type: 'match_state', matchId: this.matchId, match: summary });
    }
  }

  resume(): void {
    this.repo.updateMatchState(this.matchId, { paused: false });
    const summary = this.repo.getMatchSummary(this.matchId);
    if (summary) {
      void this.bus.publish(this.matchId, { type: 'match_state', matchId: this.matchId, match: summary });
    }
  }

  resetRound(): void {
    if (this.transitionTimer) {
      clearTimeout(this.transitionTimer);
      this.transitionTimer = null;
    }
    const row = this.repo.getMatchRow(this.matchId);
    if (!row) return;
    // IMPORTANT: never reset last_seq — keep sequence numbers strictly increasing forever!
    this.repo.updateMatchState(this.matchId, {
      round: row.round + 1,
      innings: 1,
      status: 'live',
      resultText: null,
      paused: false,
    });
    this.crease = {
      round: row.round + 1,
      innings: 1,
      strikerIdx: 0,
      nonStrikerIdx: 1,
      nextBatterIdx: 2,
      lastBowlerIdx: -1,
      legalBalls: 0,
      wickets: 0,
    };
    const summary = this.repo.getMatchSummary(this.matchId);
    if (summary) {
      void this.bus.publish(this.matchId, { type: 'match_state', matchId: this.matchId, match: summary });
    }
  }

  private async tick(): Promise<void> {
    const row = this.repo.getMatchRow(this.matchId);
    if (!row || row.paused === 1 || row.status !== 'live') return;
    await this.simulateNextBall('ball');
  }

  private ensureCreaseState(): CreaseState {
    const row = this.repo.getMatchRow(this.matchId);
    if (!row) {
      throw new Error(`Match ${this.matchId} not found`);
    }
    if (this.crease && this.crease.round === row.round && this.crease.innings === row.innings) {
      return this.crease;
    }

    // Reconstruct crease state from persisted balls so server restarts stay consistent
    const balls = this.repo.getBallsForRoundInnings(this.matchId, row.round, row.innings);
    const battingOrder = row.innings === 1 ? INDIA_BATTERS : AUSTRALIA_BATTERS;
    const legalBalls = balls.filter((b) => b.isLegal).length;
    const wickets = balls.filter((b) => b.isWicket).length;

    let strikerIdx = 0;
    let nonStrikerIdx = 1;
    let nextBatterIdx = 2;

    if (balls.length > 0) {
      const last = balls[balls.length - 1];
      const sIdx = battingOrder.indexOf(last.batter);
      const nsIdx = battingOrder.indexOf(last.nonStriker);
      if (sIdx >= 0) strikerIdx = sIdx;
      if (nsIdx >= 0) nonStrikerIdx = nsIdx;
      nextBatterIdx = Math.min(Math.max(strikerIdx, nonStrikerIdx) + 1 + Math.max(0, wickets - Math.max(0, nextBatterIdx - 2)), battingOrder.length - 1);
      // Use actual unique batters seen
      const seen = new Set(balls.map((b) => b.batter));
      for (const b of balls) {
        if (b.dismissedBatter) seen.add(b.dismissedBatter);
        seen.add(b.nonStriker);
      }
      nextBatterIdx = Math.min(seen.size, battingOrder.length - 1);

      if (last.isWicket && wickets < 10) {
        if (last.dismissedBatter === battingOrder[strikerIdx]) {
          strikerIdx = nextBatterIdx;
          nextBatterIdx = Math.min(nextBatterIdx + 1, battingOrder.length - 1);
        } else {
          nonStrikerIdx = nextBatterIdx;
          nextBatterIdx = Math.min(nextBatterIdx + 1, battingOrder.length - 1);
        }
      }
      if (last.batRuns % 2 === 1 && !last.isWicket) {
        [strikerIdx, nonStrikerIdx] = [nonStrikerIdx, strikerIdx];
      }
      if (last.isLegal && legalBalls % 6 === 0) {
        [strikerIdx, nonStrikerIdx] = [nonStrikerIdx, strikerIdx];
      }
    }

    this.crease = {
      round: row.round,
      innings: row.innings,
      strikerIdx,
      nonStrikerIdx,
      nextBatterIdx,
      lastBowlerIdx: -1,
      legalBalls,
      wickets,
    };
    return this.crease;
  }

  private rollOutcome(action: SimulateAction): {
    batRuns: number;
    extras: number;
    extraType: ExtraType;
    isLegal: boolean;
    isWicket: boolean;
    wicketType: WicketType;
    label: string;
  } {
    if (action === 'dot') {
      return { batRuns: 0, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null, label: '0' };
    }
    if (action === 'four') {
      return { batRuns: 4, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null, label: '4' };
    }
    if (action === 'six') {
      return { batRuns: 6, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null, label: '6' };
    }
    if (action === 'wide') {
      return { batRuns: 0, extras: 1, extraType: 'wide', isLegal: false, isWicket: false, wicketType: null, label: 'WD' };
    }
    if (action === 'noball') {
      return { batRuns: 0, extras: 1, extraType: 'noball', isLegal: false, isWicket: false, wicketType: null, label: 'NB' };
    }
    if (action === 'wicket') {
      const types: WicketType[] = ['caught', 'bowled', 'lbw', 'runout'];
      const wicketType = types[Math.floor(Math.random() * types.length)];
      return { batRuns: 0, extras: 0, extraType: null, isLegal: true, isWicket: true, wicketType, label: 'W' };
    }

    // Realistic T20 delivery probability distribution
    const r = Math.random();
    if (r < 0.28) {
      return { batRuns: 0, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null, label: '0' };
    }
    if (r < 0.56) {
      return { batRuns: 1, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null, label: '1' };
    }
    if (r < 0.67) {
      return { batRuns: 2, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null, label: '2' };
    }
    if (r < 0.69) {
      return { batRuns: 3, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null, label: '3' };
    }
    if (r < 0.81) {
      return { batRuns: 4, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null, label: '4' };
    }
    if (r < 0.89) {
      return { batRuns: 6, extras: 0, extraType: null, isLegal: true, isWicket: false, wicketType: null, label: '6' };
    }
    if (r < 0.945) {
      const types: WicketType[] = ['caught', 'bowled', 'lbw', 'runout'];
      const wicketType = types[Math.floor(Math.random() * types.length)];
      return { batRuns: 0, extras: 0, extraType: null, isLegal: true, isWicket: true, wicketType, label: 'W' };
    }
    if (r < 0.975) {
      return { batRuns: 0, extras: 1, extraType: 'wide', isLegal: false, isWicket: false, wicketType: null, label: 'WD' };
    }
    if (r < 0.99) {
      return { batRuns: 1, extras: 1, extraType: 'noball', isLegal: false, isWicket: false, wicketType: null, label: 'NB+1' };
    }
    return { batRuns: 0, extras: 1, extraType: 'legbye', isLegal: true, isWicket: false, wicketType: null, label: '1LB' };
  }

  async simulateNextBall(action: SimulateAction = 'ball'): Promise<BallEvent | null> {
    if (this.busy) return null;
    this.busy = true;
    try {
      let row = this.repo.getMatchRow(this.matchId);
      if (!row) return null;

      // If admin forces a ball during break/completed, start next phase cleanly
      if (row.status === 'innings_break') {
        this.startSecondInnings();
        row = this.repo.getMatchRow(this.matchId)!;
      } else if (row.status === 'completed') {
        this.resetRound();
        row = this.repo.getMatchRow(this.matchId)!;
      }

      const crease = this.ensureCreaseState();
      const battingOrder = row.innings === 1 ? INDIA_BATTERS : AUSTRALIA_BATTERS;
      const bowlingOrder = row.innings === 1 ? AUSTRALIA_BOWLERS : INDIA_BOWLERS;

      const over = Math.floor(crease.legalBalls / 6) + 1;
      const bowlerIdx = (over - 1) % bowlingOrder.length;
      const batter = battingOrder[crease.strikerIdx] || battingOrder[0];
      const nonStriker = battingOrder[crease.nonStrikerIdx] || battingOrder[1];
      const bowler = bowlingOrder[bowlerIdx];

      const outcome = this.rollOutcome(action);
      const runs = outcome.batRuns + outcome.extras;
      const newLegalBalls = crease.legalBalls + (outcome.isLegal ? 1 : 0);
      const ballInOver = outcome.isLegal ? ((newLegalBalls - 1) % 6) + 1 : 0;

      const firstInningsBalls = this.repo.getBallsForRoundInnings(this.matchId, row.round, 1);
      const currentBalls =
        row.innings === 1
          ? firstInningsBalls
          : this.repo.getBallsForRoundInnings(this.matchId, row.round, 2);

      const target =
        row.innings === 2
          ? firstInningsBalls.reduce((sum, b) => sum + b.runs, 0) + 1
          : null;

      const score = computeScoreSnapshot(
        [...currentBalls, { runs, isWicket: outcome.isWicket, isLegal: outcome.isLegal }],
        row.overs_per_innings,
        target
      );

      const nextSeq = row.last_seq + 1;
      const ball: BallEvent = {
        seq: nextSeq,
        matchId: this.matchId,
        round: row.round,
        innings: row.innings,
        over,
        ballInOver,
        isLegal: outcome.isLegal,
        runs,
        batRuns: outcome.batRuns,
        extras: outcome.extras,
        extraType: outcome.extraType,
        isWicket: outcome.isWicket,
        wicketType: outcome.wicketType,
        batter,
        dismissedBatter: outcome.isWicket ? batter : null,
        bowler,
        nonStriker,
        label: outcome.label,
        commentary: null,
        score,
        createdAt: new Date().toISOString(),
      };

      // 1. Persist ball atomically BEFORE broadcasting
      this.repo.insertBall(ball);

      // 2. Broadcast ball immediately over WS hub (MUST stay well under 1s and NEVER wait for LLM)
      await this.bus.publish(this.matchId, { type: 'ball', ...ball });

      // 3. Fire-and-forget async AI commentary (never blocks live feed!)
      void this.attachCommentaryAsync(ball);

      // 4. Fire-and-forget Web Push notification for wickets (Bonus)
      if (ball.isWicket) {
        void sendWicketPushNotifications(this.repo, ball);
      }

      // 5. Update crease state
      crease.legalBalls = newLegalBalls;
      if (outcome.isWicket) {
        crease.wickets += 1;
        if (crease.wickets < 10) {
          crease.strikerIdx = crease.nextBatterIdx;
          crease.nextBatterIdx = Math.min(crease.nextBatterIdx + 1, battingOrder.length - 1);
        }
      } else if (outcome.batRuns % 2 === 1) {
        [crease.strikerIdx, crease.nonStrikerIdx] = [crease.nonStrikerIdx, crease.strikerIdx];
      }

      // 6. Check over completion -> score predictions and broadcast leaderboard!
      const overJustCompleted = outcome.isLegal && ballInOver === 6;
      if (overJustCompleted) {
        [crease.strikerIdx, crease.nonStrikerIdx] = [crease.nonStrikerIdx, crease.strikerIdx];
        const overRuns = [...currentBalls, ball]
          .filter((b) => b.over === over)
          .reduce((sum, b) => sum + b.runs, 0);
        const scoredCount = this.repo.scoreCompletedOverPredictions(
          this.matchId,
          row.round,
          row.innings,
          over,
          overRuns
        );
        if (scoredCount > 0) {
          const leaderboard = this.repo.getLeaderboard(this.matchId);
          await this.bus.publish(this.matchId, {
            type: 'leaderboard',
            matchId: this.matchId,
            leaderboard,
          });
        }
      }

      // 7. Check innings / match completion
      const allOut = score.wickets >= 10;
      const oversDone = score.legalBalls >= row.overs_per_innings * 6;
      const targetChased = row.innings === 2 && target !== null && score.runs >= target;

      if (allOut || oversDone || targetChased) {
        // Score any remaining partial over predictions if innings ended early (all out / chase)
        if (!overJustCompleted) {
          const partialOverRuns = [...currentBalls, ball]
            .filter((b) => b.over === over)
            .reduce((sum, b) => sum + b.runs, 0);
          const scoredCount = this.repo.scoreCompletedOverPredictions(
            this.matchId,
            row.round,
            row.innings,
            over,
            partialOverRuns
          );
          if (scoredCount > 0) {
            await this.bus.publish(this.matchId, {
              type: 'leaderboard',
              matchId: this.matchId,
              leaderboard: this.repo.getLeaderboard(this.matchId),
            });
          }
        }

        const updatedBalls = [...currentBalls, ball];
        const battingTeam = row.innings === 1 ? row.team_a_name : row.team_b_name;
        const bowlingTeam = row.innings === 1 ? row.team_b_name : row.team_a_name;

        // Fire-and-forget G2 AI innings summary with 3 highlights
        void this.publishInningsSummaryAsync({
          round: row.round,
          innings: row.innings,
          battingTeam,
          bowlingTeam,
          balls: updatedBalls,
        });

        if (row.innings === 1) {
          this.repo.updateMatchState(this.matchId, { status: 'innings_break' });
          this.transitionTimer = setTimeout(() => {
            this.startSecondInnings();
          }, config.inningsBreakMs);
        } else {
          const firstTotal = firstInningsBalls.reduce((sum, b) => sum + b.runs, 0);
          let resultText: string;
          if (score.runs > firstTotal) {
            resultText = `${row.team_b_name} won by ${10 - score.wickets} wicket${10 - score.wickets === 1 ? '' : 's'}`;
          } else if (score.runs < firstTotal) {
            resultText = `${row.team_a_name} won by ${firstTotal - score.runs} run${firstTotal - score.runs === 1 ? '' : 's'}`;
          } else {
            resultText = 'Match Tied!';
          }
          this.repo.updateMatchState(this.matchId, { status: 'completed', resultText });
          this.transitionTimer = setTimeout(() => {
            this.resetRound();
          }, config.matchResetDelayMs);
        }
      }

      const summary = this.repo.getMatchSummary(this.matchId);
      if (summary) {
        await this.bus.publish(this.matchId, {
          type: 'match_state',
          matchId: this.matchId,
          match: summary,
        });
      }

      return ball;
    } finally {
      this.busy = false;
    }
  }

  private startSecondInnings(): void {
    const row = this.repo.getMatchRow(this.matchId);
    if (!row) return;
    this.repo.updateMatchState(this.matchId, { innings: 2, status: 'live' });
    this.crease = {
      round: row.round,
      innings: 2,
      strikerIdx: 0,
      nonStrikerIdx: 1,
      nextBatterIdx: 2,
      lastBowlerIdx: -1,
      legalBalls: 0,
      wickets: 0,
    };
    const summary = this.repo.getMatchSummary(this.matchId);
    if (summary) {
      void this.bus.publish(this.matchId, {
        type: 'match_state',
        matchId: this.matchId,
        match: summary,
      });
    }
  }

  private async attachCommentaryAsync(ball: BallEvent): Promise<void> {
    try {
      const commentary = await generateBallCommentary(ball);
      this.repo.updateBallCommentary(ball.matchId, ball.seq, commentary);
      await this.bus.publish(ball.matchId, {
        type: 'commentary',
        matchId: ball.matchId,
        seq: ball.seq,
        commentary,
      });
    } catch (err) {
      console.error('[Commentary] Error generating commentary:', err);
    }
  }

  private async publishInningsSummaryAsync(params: {
    round: number;
    innings: 1 | 2;
    battingTeam: string;
    bowlingTeam: string;
    balls: BallEvent[];
  }): Promise<void> {
    try {
      const data = await generateInningsSummary(params);
      this.repo.saveInningsSummary(this.matchId, data);
      await this.bus.publish(this.matchId, {
        type: 'innings_summary',
        matchId: this.matchId,
        data,
      });
    } catch (err) {
      console.error('[Summary] Error generating innings summary:', err);
    }
  }
}
