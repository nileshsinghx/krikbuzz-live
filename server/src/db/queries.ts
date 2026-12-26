import crypto from 'node:crypto';
import type {
  BallEvent,
  ChatMessage,
  ExtraType,
  InningsSummaryData,
  LeaderboardEntry,
  MatchDetail,
  MatchStatus,
  MatchSummary,
  PredictionBucket,
  PredictionDistribution,
  PredictionRecord,
  Role,
  ScoreSnapshot,
  UserPublic,
  WicketType,
} from '../../../shared/types.js';
import type { DbInstance } from './index.js';
import {
  computeCurrentPartnership,
  computeInningsStats,
  computeScoreSnapshot,
  computeWinProbability,
  scorePrediction,
} from '../cricket/stats.js';

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  role: Role;
  created_at: string;
}

export interface MatchRow {
  id: string;
  title: string;
  venue: string;
  format: string;
  overs_per_innings: number;
  status: MatchStatus;
  team_a_name: string;
  team_a_short: string;
  team_a_color: string;
  team_b_name: string;
  team_b_short: string;
  team_b_color: string;
  round: number;
  innings: 1 | 2;
  last_seq: number;
  result_text: string | null;
  paused: number;
  updated_at: string;
}

interface BallRow {
  match_id: string;
  seq: number;
  round: number;
  innings: 1 | 2;
  over_num: number;
  ball_in_over: number;
  is_legal: number;
  runs: number;
  bat_runs: number;
  extras: number;
  extra_type: string | null;
  is_wicket: number;
  wicket_type: string | null;
  batter: string;
  dismissed_batter: string | null;
  bowler: string;
  non_striker: string;
  label: string;
  commentary: string | null;
  score_json: string;
  created_at: string;
}

interface PredictionRow {
  id: string;
  match_id: string;
  round: number;
  user_id: string;
  innings: number;
  over_num: number;
  bucket: PredictionBucket;
  status: 'pending' | 'scored';
  actual_runs: number | null;
  actual_bucket: PredictionBucket | null;
  points_awarded: number;
  created_at: string;
}

function mapBallRow(row: BallRow): BallEvent {
  return {
    seq: row.seq,
    matchId: row.match_id,
    round: row.round,
    innings: row.innings,
    over: row.over_num,
    ballInOver: row.ball_in_over,
    isLegal: row.is_legal === 1,
    runs: row.runs,
    batRuns: row.bat_runs,
    extras: row.extras,
    extraType: (row.extra_type || null) as ExtraType,
    isWicket: row.is_wicket === 1,
    wicketType: (row.wicket_type || null) as WicketType,
    batter: row.batter,
    dismissedBatter: row.dismissed_batter,
    bowler: row.bowler,
    nonStriker: row.non_striker,
    label: row.label,
    commentary: row.commentary,
    score: JSON.parse(row.score_json) as ScoreSnapshot,
    createdAt: row.created_at,
  };
}

export class Repository {
  constructor(private db: DbInstance) {}

  // --- Users ---
  findUserByEmail(email: string): UserRow | undefined {
    return this.db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase()) as
      | UserRow
      | undefined;
  }

  findUserById(id: string): UserPublic | undefined {
    const row = this.db
      .prepare('SELECT id, email, name, role FROM users WHERE id = ?')
      .get(id) as UserPublic | undefined;
    return row;
  }

  createUser(email: string, passwordHash: string, name: string, role: Role = 'fan'): UserPublic {
    const id = `u-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const normalizedEmail = email.trim().toLowerCase();
    this.db
      .prepare(
        'INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(id, normalizedEmail, passwordHash, name.trim(), role, now);
    return { id, email: normalizedEmail, name: name.trim(), role };
  }

  // --- Matches ---
  getMatchRow(matchId: string): MatchRow | undefined {
    return this.db.prepare('SELECT * FROM matches WHERE id = ?').get(matchId) as
      | MatchRow
      | undefined;
  }

  listMatchRows(): MatchRow[] {
    return this.db.prepare('SELECT * FROM matches ORDER BY id = ? DESC, updated_at DESC').all('demo') as unknown as MatchRow[];
  }

  updateMatchState(
    matchId: string,
    patch: Partial<{
      status: MatchStatus;
      round: number;
      innings: 1 | 2;
      lastSeq: number;
      resultText: string | null;
      paused: boolean;
    }>
  ): void {
    const row = this.getMatchRow(matchId);
    if (!row) return;
    const now = new Date().toISOString();
    this.db
      .prepare(`
        UPDATE matches
        SET status = ?, round = ?, innings = ?, last_seq = ?, result_text = ?, paused = ?, updated_at = ?
        WHERE id = ?
      `)
      .run(
        patch.status ?? row.status,
        patch.round ?? row.round,
        patch.innings ?? row.innings,
        patch.lastSeq ?? row.last_seq,
        patch.resultText !== undefined ? patch.resultText : row.result_text,
        patch.paused !== undefined ? (patch.paused ? 1 : 0) : row.paused,
        now,
        matchId
      );
  }

  // --- Balls ---
  insertBall(ball: BallEvent): void {
    this.db
      .prepare(`
        INSERT INTO balls (
          match_id, seq, round, innings, over_num, ball_in_over, is_legal,
          runs, bat_runs, extras, extra_type, is_wicket, wicket_type,
          batter, dismissed_batter, bowler, non_striker, label, commentary, score_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        ball.matchId,
        ball.seq,
        ball.round,
        ball.innings,
        ball.over,
        ball.ballInOver,
        ball.isLegal ? 1 : 0,
        ball.runs,
        ball.batRuns,
        ball.extras,
        ball.extraType,
        ball.isWicket ? 1 : 0,
        ball.wicketType,
        ball.batter,
        ball.dismissedBatter,
        ball.bowler,
        ball.nonStriker,
        ball.label,
        ball.commentary,
        JSON.stringify(ball.score),
        ball.createdAt
      );
    this.updateMatchState(ball.matchId, { lastSeq: ball.seq });
  }

  updateBallCommentary(matchId: string, seq: number, commentary: string): void {
    this.db
      .prepare('UPDATE balls SET commentary = ? WHERE match_id = ? AND seq = ?')
      .run(commentary, matchId, seq);
  }

  getBallsSince(matchId: string, sinceSeq: number, limit = 500): BallEvent[] {
    const rows = this.db
      .prepare('SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC LIMIT ?')
      .all(matchId, sinceSeq, limit) as unknown as BallRow[];
    return rows.map(mapBallRow);
  }

  getBallsForRoundInnings(matchId: string, round: number, innings: 1 | 2): BallEvent[] {
    const rows = this.db
      .prepare(
        'SELECT * FROM balls WHERE match_id = ? AND round = ? AND innings = ? ORDER BY seq ASC'
      )
      .all(matchId, round, innings) as unknown as BallRow[];
    return rows.map(mapBallRow);
  }

  getBallsForRound(matchId: string, round: number): BallEvent[] {
    const rows = this.db
      .prepare('SELECT * FROM balls WHERE match_id = ? AND round = ? ORDER BY seq ASC')
      .all(matchId, round) as unknown as BallRow[];
    return rows.map(mapBallRow);
  }

  getLastBall(matchId: string): BallEvent | null {
    const row = this.db
      .prepare('SELECT * FROM balls WHERE match_id = ? ORDER BY seq DESC LIMIT 1')
      .get(matchId) as BallRow | undefined;
    return row ? mapBallRow(row) : null;
  }

  // --- Summaries ---
  saveInningsSummary(matchId: string, data: InningsSummaryData): void {
    this.db
      .prepare(`
        INSERT OR REPLACE INTO innings_summaries (
          match_id, round, innings, batting_team, bowling_team, runs, wickets, overs, summary, highlights_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        matchId,
        data.round,
        data.innings,
        data.battingTeam,
        data.bowlingTeam,
        data.runs,
        data.wickets,
        data.overs,
        data.summary,
        JSON.stringify(data.highlights),
        data.createdAt
      );
  }

  getInningsSummaries(matchId: string, round?: number): InningsSummaryData[] {
    const rows = (
      round !== undefined
        ? this.db
            .prepare(
              'SELECT * FROM innings_summaries WHERE match_id = ? AND round = ? ORDER BY innings ASC'
            )
            .all(matchId, round)
        : this.db
            .prepare(
              'SELECT * FROM innings_summaries WHERE match_id = ? ORDER BY round DESC, innings ASC LIMIT 6'
            )
            .all(matchId)
    ) as unknown as Array<{
      round: number;
      innings: 1 | 2;
      batting_team: string;
      bowling_team: string;
      runs: number;
      wickets: number;
      overs: string;
      summary: string;
      highlights_json: string;
      created_at: string;
    }>;

    return rows.map((r) => ({
      round: r.round,
      innings: r.innings,
      battingTeam: r.batting_team,
      bowlingTeam: r.bowling_team,
      runs: r.runs,
      wickets: r.wickets,
      overs: r.overs,
      summary: r.summary,
      highlights: JSON.parse(r.highlights_json) as string[],
      createdAt: r.created_at,
    }));
  }

  // --- Match projections ---
  getMatchSummary(matchId: string): MatchSummary | null {
    const row = this.getMatchRow(matchId);
    if (!row) return null;

    const firstBalls = this.getBallsForRoundInnings(matchId, row.round, 1);
    const secondBalls = row.innings === 2 ? this.getBallsForRoundInnings(matchId, row.round, 2) : [];
    const firstSnap = computeScoreSnapshot(firstBalls, row.overs_per_innings, null);
    const currentBalls = row.innings === 1 ? firstBalls : secondBalls;
    const target = row.innings === 2 ? firstSnap.runs + 1 : null;
    const score = computeScoreSnapshot(currentBalls, row.overs_per_innings, target);

    const battingTeam = row.innings === 1 ? row.team_a_name : row.team_b_name;
    const bowlingTeam = row.innings === 1 ? row.team_b_name : row.team_a_name;

    const currentOverInProgress = Math.floor(score.legalBalls / 6) + 1;
    // A fan can predict the next over that hasn't had a ball bowled yet.
    // Before over 1 starts (legalBalls === 0), over 1 is predictable; once legalBalls >= 1, next is floor(legalBalls/6)+2?
    // When legalBalls === 6 (between over 1 and over 2), over 2 hasn't started yet -> legalBalls % 6 === 0 => currentOverInProgress.
    const nextOverCandidate =
      score.legalBalls % 6 === 0 && score.legalBalls > 0
        ? currentOverInProgress
        : score.legalBalls === 0
          ? 1
          : currentOverInProgress + 1;
    const nextPredictableOver =
      row.status === 'live' && nextOverCandidate <= row.overs_per_innings ? nextOverCandidate : null;

    return {
      id: row.id,
      title: row.title,
      venue: row.venue,
      format: row.format,
      oversPerInnings: row.overs_per_innings,
      status: row.status,
      teamA: { name: row.team_a_name, shortName: row.team_a_short, color: row.team_a_color },
      teamB: { name: row.team_b_name, shortName: row.team_b_short, color: row.team_b_color },
      round: row.round,
      innings: row.innings,
      battingTeam,
      bowlingTeam,
      score,
      firstInningsScore:
        row.innings === 2
          ? {
              runs: firstSnap.runs,
              wickets: firstSnap.wickets,
              overs: firstSnap.overs,
              team: row.team_a_name,
            }
          : null,
      lastSeq: row.last_seq,
      resultText: row.result_text,
      nextPredictableOver,
      currentOverInProgress: Math.min(currentOverInProgress, row.overs_per_innings),
      paused: row.paused === 1,
      winProbability: computeWinProbability(score, row.innings, row.overs_per_innings),
      updatedAt: row.updated_at,
    };
  }

  getMatchDetail(matchId: string): MatchDetail | null {
    const summary = this.getMatchSummary(matchId);
    if (!summary) return null;

    const firstBalls = this.getBallsForRoundInnings(matchId, summary.round, 1);
    const secondBalls =
      summary.innings === 2 ? this.getBallsForRoundInnings(matchId, summary.round, 2) : [];
    const currentBalls = summary.innings === 1 ? firstBalls : secondBalls;
    const currentStats = computeInningsStats(currentBalls);
    const firstStats = computeInningsStats(firstBalls);

    const lastBall = currentBalls.length > 0 ? currentBalls[currentBalls.length - 1] : null;
    const overTotals = [
      ...firstStats.overTotals.map((o) => ({ innings: 1, ...o })),
      ...currentStats.overTotals
        .filter(() => summary.innings === 2)
        .map((o) => ({ innings: 2, ...o })),
    ];

    return {
      ...summary,
      batters: currentStats.batters,
      bowlers: currentStats.bowlers,
      firstInningsBatters: firstStats.batters,
      firstInningsBowlers: firstStats.bowlers,
      fallOfWickets: currentStats.fallOfWickets,
      extras: currentStats.extras,
      currentStriker: lastBall ? lastBall.batter : null,
      currentNonStriker: lastBall ? lastBall.nonStriker : null,
      currentBowler: lastBall ? lastBall.bowler : null,
      recentBalls: currentBalls.slice(-30).reverse(),
      overTotals,
      inningsSummaries: this.getInningsSummaries(matchId, summary.round),
      partnership: computeCurrentPartnership(currentBalls),
      phaseStats: {
        fours: currentStats.fours,
        sixes: currentStats.sixes,
        dots: currentStats.dots,
        dotPct:
          currentStats.legalBalls > 0
            ? Math.round((currentStats.dots / currentStats.legalBalls) * 100)
            : 0,
        boundaryPct:
          currentStats.legalBalls > 0
            ? Math.round(((currentStats.fours + currentStats.sixes) / currentStats.legalBalls) * 100)
            : 0,
      },
    };
  }

  // --- Predictions ---
  createPrediction(
    matchId: string,
    round: number,
    userId: string,
    innings: number,
    over: number,
    bucket: PredictionBucket
  ): PredictionRecord {
    const id = `pred-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO predictions (
          id, match_id, round, user_id, innings, over_num, bucket, status, points_awarded, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 0, ?)
      `)
      .run(id, matchId, round, userId, innings, over, bucket, now);
    return {
      id,
      matchId,
      round,
      userId,
      innings,
      over,
      bucket,
      status: 'pending',
      actualRuns: null,
      actualBucket: null,
      pointsAwarded: 0,
      createdAt: now,
    };
  }

  getPredictionDistribution(
    matchId: string,
    round: number,
    innings: number,
    over: number
  ): PredictionDistribution {
    const rows = this.db
      .prepare(`
        SELECT bucket, COUNT(*) as cnt
        FROM predictions
        WHERE match_id = ? AND round = ? AND innings = ? AND over_num = ?
        GROUP BY bucket
      `)
      .all(matchId, round, innings, over) as unknown as Array<{ bucket: PredictionBucket; cnt: number }>;

    const counts: Record<PredictionBucket, number> = { '0-5': 0, '6-10': 0, '11+': 0 };
    let total = 0;
    for (const r of rows) {
      counts[r.bucket] = Number(r.cnt);
      total += Number(r.cnt);
    }
    return { matchId, innings, over, total, counts };
  }

  getUserPredictions(matchId: string, userId: string, limit = 25): PredictionRecord[] {
    const rows = this.db
      .prepare(
        'SELECT * FROM predictions WHERE match_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT ?'
      )
      .all(matchId, userId, limit) as unknown as PredictionRow[];
    return rows.map((r) => ({
      id: r.id,
      matchId: r.match_id,
      round: r.round,
      userId: r.user_id,
      innings: r.innings,
      over: r.over_num,
      bucket: r.bucket,
      status: r.status,
      actualRuns: r.actual_runs,
      actualBucket: r.actual_bucket,
      pointsAwarded: r.points_awarded,
      createdAt: r.created_at,
    }));
  }

  scoreCompletedOverPredictions(
    matchId: string,
    round: number,
    innings: number,
    over: number,
    actualRuns: number
  ): number {
    const pending = this.db
      .prepare(`
        SELECT id, bucket FROM predictions
        WHERE match_id = ? AND round = ? AND innings = ? AND over_num = ? AND status = 'pending'
      `)
      .all(matchId, round, innings, over) as unknown as Array<{ id: string; bucket: PredictionBucket }>;

    if (pending.length === 0) return 0;

    const updateStmt = this.db.prepare(`
      UPDATE predictions
      SET status = 'scored', actual_runs = ?, actual_bucket = ?, points_awarded = ?
      WHERE id = ?
    `);

    for (const row of pending) {
      const scored = scorePrediction(row.bucket, actualRuns);
      updateStmt.run(actualRuns, scored.actualBucket, scored.points, row.id);
    }
    return pending.length;
  }

  getLeaderboard(matchId: string, limit = 50): LeaderboardEntry[] {
    const rows = this.db
      .prepare(`
        SELECT
          p.user_id,
          u.name,
          COALESCE(SUM(p.points_awarded), 0) AS points,
          COALESCE(SUM(CASE WHEN p.points_awarded = 10 THEN 1 ELSE 0 END), 0) AS exact_hits,
          COALESCE(SUM(CASE WHEN p.points_awarded = 3 THEN 1 ELSE 0 END), 0) AS close_hits,
          COUNT(p.id) AS total_predictions
        FROM predictions p
        JOIN users u ON u.id = p.user_id
        WHERE p.match_id = ?
        GROUP BY p.user_id, u.name
        ORDER BY points DESC, exact_hits DESC, close_hits DESC, u.name ASC
        LIMIT ?
      `)
      .all(matchId, limit) as unknown as Array<{
      user_id: string;
      name: string;
      points: number;
      exact_hits: number;
      close_hits: number;
      total_predictions: number;
    }>;

    return rows.map((r, idx) => ({
      rank: idx + 1,
      userId: r.user_id,
      name: r.name,
      points: Number(r.points),
      exactHits: Number(r.exact_hits),
      closeHits: Number(r.close_hits),
      totalPredictions: Number(r.total_predictions),
    }));
  }

  // --- Chat ---
  insertChatMessage(matchId: string, user: UserPublic, text: string): ChatMessage {
    const id = `msg-${crypto.randomUUID()}`;
    const createdAt = new Date().toISOString();
    this.db
      .prepare(`
        INSERT INTO chat_messages (id, match_id, user_id, user_name, user_role, text, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(id, matchId, user.id, user.name, user.role, text, createdAt);
    return { id, matchId, userId: user.id, name: user.name, role: user.role, text, createdAt };
  }

  getRecentChatMessages(matchId: string, limit = 50): ChatMessage[] {
    const rows = this.db
      .prepare(
        'SELECT id, match_id, user_id, user_name, user_role, text, created_at FROM chat_messages WHERE match_id = ? ORDER BY created_at DESC LIMIT ?'
      )
      .all(matchId, limit) as unknown as Array<{
      id: string;
      match_id: string;
      user_id: string;
      user_name: string;
      user_role: Role;
      text: string;
      created_at: string;
    }>;
    return rows.reverse().map((r) => ({
      id: r.id,
      matchId: r.match_id,
      userId: r.user_id,
      name: r.user_name,
      role: r.user_role,
      text: r.text,
      createdAt: r.created_at,
    }));
  }

  // --- Push Subscriptions ---
  savePushSubscription(endpoint: string, p256dh: string, auth: string, userId?: string): void {
    this.db
      .prepare(`
        INSERT OR REPLACE INTO push_subscriptions (endpoint, user_id, p256dh, auth, created_at)
        VALUES (?, ?, ?, ?, ?)
      `)
      .run(endpoint, userId ?? null, p256dh, auth, new Date().toISOString());
  }

  getAllPushSubscriptions(): Array<{ endpoint: string; p256dh: string; auth: string }> {
    return this.db
      .prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions')
      .all() as unknown as Array<{ endpoint: string; p256dh: string; auth: string }>;
  }

  deletePushSubscription(endpoint: string): void {
    this.db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(endpoint);
  }
}
