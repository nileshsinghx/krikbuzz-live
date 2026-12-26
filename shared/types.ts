export type Role = 'fan' | 'admin';

export type PredictionBucket = '0-5' | '6-10' | '11+';

export type ExtraType = 'wide' | 'noball' | 'bye' | 'legbye' | null;

export type WicketType = 'bowled' | 'caught' | 'lbw' | 'runout' | 'stumped' | null;

export type MatchStatus = 'live' | 'innings_break' | 'completed' | 'scheduled';

export interface UserPublic {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export interface ScoreSnapshot {
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  target: number | null;
  requiredRunRate: number | null;
  ballsRemaining: number;
}

export interface BallEvent {
  seq: number;
  matchId: string;
  round: number;
  innings: 1 | 2;
  over: number; // 1-indexed over number (e.g., 1 for 0.1..0.6)
  ballInOver: number; // legal ball index within over (1..6), or 0 for extra before next legal ball
  isLegal: boolean;
  runs: number; // total runs added to team score on this ball (bat + extras)
  batRuns: number;
  extras: number;
  extraType: ExtraType;
  isWicket: boolean;
  wicketType: WicketType;
  batter: string;
  dismissedBatter: string | null;
  bowler: string;
  nonStriker: string;
  label: string; // e.g., "0", "1", "4", "6", "W", "WD", "NB"
  commentary: string | null;
  score: ScoreSnapshot;
  createdAt: string;
}

export interface BatterStat {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
  dismissal: string | null;
}

export interface BowlerStat {
  name: string;
  legalBalls: number;
  overs: string;
  runsConceded: number;
  wickets: number;
  wides: number;
  noBalls: number;
  economy: number;
}

export interface FallOfWicket {
  wicketNumber: number;
  batter: string;
  score: number;
  overs: string;
  bowler: string;
  type: WicketType;
}

export interface InningsSummaryData {
  round: number;
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  summary: string;
  highlights: string[];
  createdAt: string;
}

export interface TeamInfo {
  name: string;
  shortName: string;
  color: string;
}

export interface WinProbability {
  battingTeamPct: number;
  bowlingTeamPct: number;
  reason: string;
}

export interface PartnershipStat {
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  batters: string[];
}

export interface PredictionDistribution {
  matchId: string;
  innings: number;
  over: number;
  total: number;
  counts: Record<PredictionBucket, number>;
}

export interface MatchSummary {
  id: string;
  title: string;
  venue: string;
  format: string;
  oversPerInnings: number;
  status: MatchStatus;
  teamA: TeamInfo;
  teamB: TeamInfo;
  round: number;
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  score: ScoreSnapshot;
  firstInningsScore: { runs: number; wickets: number; overs: string; team: string } | null;
  lastSeq: number;
  resultText: string | null;
  nextPredictableOver: number | null;
  currentOverInProgress: number;
  paused: boolean;
  winProbability: WinProbability;
  updatedAt: string;
}

export interface MatchDetail extends MatchSummary {
  batters: BatterStat[];
  bowlers: BowlerStat[];
  firstInningsBatters: BatterStat[];
  firstInningsBowlers: BowlerStat[];
  fallOfWickets: FallOfWicket[];
  extras: { total: number; wides: number; noBalls: number; byes: number; legByes: number };
  currentStriker: string | null;
  currentNonStriker: string | null;
  currentBowler: string | null;
  recentBalls: BallEvent[];
  overTotals: { innings: number; over: number; runs: number; wickets: number; bucket: PredictionBucket; completed: boolean }[];
  inningsSummaries: InningsSummaryData[];
  partnership: PartnershipStat;
  phaseStats: { fours: number; sixes: number; dots: number; dotPct: number; boundaryPct: number };
}

export interface PredictionRecord {
  id: string;
  matchId: string;
  round: number;
  userId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  status: 'pending' | 'scored';
  actualRuns: number | null;
  actualBucket: PredictionBucket | null;
  pointsAwarded: number;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  points: number;
  exactHits: number;
  closeHits: number;
  totalPredictions: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  name: string;
  role: Role;
  text: string;
  createdAt: string;
}

export type WsServerMessage =
  | { type: 'connected'; matchId: string; lastSeq: number; replaying: boolean; serverTime: string }
  | { type: 'replay_complete'; matchId: string; replayedCount: number; lastSeq: number }
  | ({ type: 'ball' } & BallEvent)
  | { type: 'commentary'; matchId: string; seq: number; commentary: string }
  | { type: 'chat'; matchId: string; message: ChatMessage }
  | { type: 'leaderboard'; matchId: string; leaderboard: LeaderboardEntry[] }
  | { type: 'prediction_distribution'; matchId: string; distribution: PredictionDistribution }
  | { type: 'viewers'; matchId: string; count: number }
  | { type: 'innings_summary'; matchId: string; data: InningsSummaryData }
  | { type: 'match_state'; matchId: string; match: MatchSummary }
  | { type: 'pong'; ts: number; clientTs?: number }
  | { type: 'error'; message: string };
