import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateRunRate,
  computeCurrentPartnership,
  computeInningsStats,
  computeScoreSnapshot,
  computeWinProbability,
  formatOvers,
  getBucketForRuns,
  scorePrediction,
} from '../server/src/cricket/stats.js';
import { ruleBasedModeration } from '../server/src/ai/moderation.js';
import { collectAllowedNumbers, extractNumbers } from '../server/src/ai/llm.js';
import { answerMatchQuestion } from '../server/src/ai/qa.js';
import type { BallEvent, MatchSummary } from '../shared/types.js';

function makeBall(overrides: Partial<BallEvent> = {}): BallEvent {
  return {
    seq: 1,
    matchId: 'demo',
    round: 1,
    innings: 1,
    over: 1,
    ballInOver: 1,
    isLegal: true,
    runs: 0,
    batRuns: 0,
    extras: 0,
    extraType: null,
    isWicket: false,
    wicketType: null,
    batter: 'Virat Kohli',
    dismissedBatter: null,
    bowler: 'Mitchell Starc',
    nonStriker: 'Rohit Sharma',
    label: '0',
    commentary: null,
    score: {
      runs: 0,
      wickets: 0,
      legalBalls: 1,
      overs: '0.1',
      runRate: 0,
      target: null,
      requiredRunRate: null,
      ballsRemaining: 35,
    },
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('Cricket stats & scorecard math', () => {
  it('formats overs using legal balls only', () => {
    assert.equal(formatOvers(0), '0.0');
    assert.equal(formatOvers(1), '0.1');
    assert.equal(formatOvers(5), '0.5');
    assert.equal(formatOvers(6), '1.0');
    assert.equal(formatOvers(13), '2.1');
  });

  it('ignores wides and no-balls when counting legal balls/overs', () => {
    const balls = [
      makeBall({ seq: 1, runs: 4, batRuns: 4, isLegal: true }),
      makeBall({ seq: 2, runs: 1, extras: 1, extraType: 'wide', isLegal: false }),
      makeBall({ seq: 3, runs: 2, batRuns: 1, extras: 1, extraType: 'noball', isLegal: false }),
      makeBall({ seq: 4, runs: 6, batRuns: 6, isLegal: true }),
    ];
    const snap = computeScoreSnapshot(balls, 6, null);
    assert.equal(snap.runs, 13);
    assert.equal(snap.legalBalls, 2);
    assert.equal(snap.overs, '0.2');
    assert.equal(snap.runRate, 39);
  });

  it('calculates run rate safely when legalBalls is 0', () => {
    assert.equal(calculateRunRate(5, 0), 0);
    assert.equal(calculateRunRate(12, 6), 12);
    assert.equal(calculateRunRate(15, 10), 9);
  });

  it('computes batter/bowler stats excluding wides from balls faced', () => {
    const balls = [
      makeBall({ seq: 1, batter: 'Rohit Sharma', runs: 4, batRuns: 4, label: '4' }),
      makeBall({ seq: 2, batter: 'Rohit Sharma', runs: 1, extras: 1, extraType: 'wide', isLegal: false, label: 'WD' }),
      makeBall({ seq: 3, batter: 'Rohit Sharma', runs: 0, isWicket: true, wicketType: 'bowled', dismissedBatter: 'Rohit Sharma', label: 'W' }),
    ];
    const stats = computeInningsStats(balls);
    assert.equal(stats.batters[0].balls, 2);
    assert.equal(stats.batters[0].runs, 4);
    assert.equal(stats.batters[0].out, true);
    assert.equal(stats.bowlers[0].wickets, 1);
    assert.equal(stats.bowlers[0].wides, 1);
    assert.equal(stats.bowlers[0].legalBalls, 2);
    assert.equal(stats.extras.wides, 1);
  });

  it('computes current unbroken partnership and win probability accurately', () => {
    const balls = [
      makeBall({ seq: 1, runs: 4, batRuns: 4, isWicket: true, dismissedBatter: 'Rohit Sharma' }),
      makeBall({ seq: 2, batter: 'Virat Kohli', runs: 6, batRuns: 6, label: '6' }),
      makeBall({ seq: 3, batter: 'Virat Kohli', runs: 2, batRuns: 2, label: '2' }),
    ];
    const partnership = computeCurrentPartnership(balls);
    assert.equal(partnership.runs, 8);
    assert.equal(partnership.balls, 2);
    assert.equal(partnership.sixes, 1);

    const chased = computeWinProbability(
      { runs: 60, wickets: 2, legalBalls: 24, overs: '4.0', runRate: 15, target: 60, requiredRunRate: 0, ballsRemaining: 12 },
      2,
      6
    );
    assert.equal(chased.battingTeamPct, 100);
    assert.equal(chased.bowlingTeamPct, 0);
  });
});

describe('Prediction buckets & scoring', () => {
  it('maps runs into 0-5, 6-10, 11+ accurately', () => {
    assert.equal(getBucketForRuns(0), '0-5');
    assert.equal(getBucketForRuns(5), '0-5');
    assert.equal(getBucketForRuns(6), '6-10');
    assert.equal(getBucketForRuns(10), '6-10');
    assert.equal(getBucketForRuns(11), '11+');
    assert.equal(getBucketForRuns(24), '11+');
  });

  it('awards 10 for exact, 3 for adjacent, and 0 for opposite bucket', () => {
    assert.equal(scorePrediction('0-5', 3).points, 10);
    assert.equal(scorePrediction('0-5', 8).points, 3);
    assert.equal(scorePrediction('0-5', 14).points, 0);
    assert.equal(scorePrediction('6-10', 4).points, 3);
    assert.equal(scorePrediction('6-10', 12).points, 3);
    assert.equal(scorePrediction('11+', 15).points, 10);
    assert.equal(scorePrediction('11+', 2).points, 0);
  });
});

describe('Chat moderation & AI guardrails', () => {
  it('allows normal cricket banter and blocks abuse/leetspeak/spam', () => {
    assert.equal(ruleBasedModeration('What a massive six by Kohli!').allowed, true);
    assert.equal(ruleBasedModeration('Poor bowling that over, come on team!').allowed, true);
    assert.equal(ruleBasedModeration('You are a total idiot and bastard').allowed, false);
    assert.equal(ruleBasedModeration('f*u*c*k this match').allowed, false);
    assert.equal(ruleBasedModeration('aaaaaaaaaaaaaa').allowed, false);
    assert.equal(ruleBasedModeration('free crypto click here to win').allowed, false);
  });

  it('extracts and collects numbers accurately for grounding verification', () => {
    const allowed = collectAllowedNumbers({ runs: 42, runRate: 10.5, overs: '4.0' });
    assert.ok(allowed.has('42'));
    assert.ok(allowed.has('10.5'));
    assert.ok(allowed.has('4.0'));
    assert.deepEqual(extractNumbers('Score is 42 at 10.5 rpo'), ['42', '10.5']);
  });

  it('answers top scorer from stored data and refuses out-of-scope questions', async () => {
    const summary: MatchSummary = {
      id: 'demo',
      title: 'IND vs AUS',
      venue: 'Wankhede',
      format: 'T20',
      oversPerInnings: 6,
      status: 'live',
      teamA: { name: 'India', shortName: 'IND', color: '#1d4ed8' },
      teamB: { name: 'Australia', shortName: 'AUS', color: '#d97706' },
      round: 1,
      innings: 1,
      battingTeam: 'India',
      bowlingTeam: 'Australia',
      score: { runs: 10, wickets: 0, legalBalls: 2, overs: '0.2', runRate: 30, target: null, requiredRunRate: null, ballsRemaining: 34 },
      firstInningsScore: null,
      lastSeq: 2,
      resultText: null,
      nextPredictableOver: 2,
      currentOverInProgress: 1,
      paused: false,
      winProbability: { battingTeamPct: 68, bowlingTeamPct: 32, reason: 'Proj 60 vs par 60' },
      updatedAt: new Date().toISOString(),
    };
    const balls = [
      makeBall({ seq: 1, batter: 'Virat Kohli', runs: 6, batRuns: 6, label: '6' }),
      makeBall({ seq: 2, batter: 'Rohit Sharma', runs: 4, batRuns: 4, label: '4' }),
    ];

    const topRes = await answerMatchQuestion({
      question: 'Who is the top scorer?',
      summary,
      firstInningsBalls: balls,
      secondInningsBalls: [],
    });
    assert.equal(topRes.refused, false);
    assert.match(topRes.answer, /Virat Kohli/);
    assert.match(topRes.answer, /6/);

    const weatherRes = await answerMatchQuestion({
      question: 'What is the weather forecast tomorrow?',
      summary,
      firstInningsBalls: balls,
      secondInningsBalls: [],
    });
    assert.equal(weatherRes.refused, true);
  });
});
