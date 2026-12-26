import type {
  BallEvent,
  ChatMessage,
  InningsSummaryData,
  LeaderboardEntry,
  MatchDetail,
  MatchSummary,
  PredictionBucket,
  PredictionDistribution,
  PredictionRecord,
  UserPublic,
} from './types';

const TOKEN_KEY = 'krikbuzz_token';
const USER_KEY = 'krikbuzz_user';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getStoredUser(): UserPublic | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as UserPublic) : null;
  } catch {
    return null;
  }
}

export function storeAuth(token: string, user: UserPublic): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuth(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public data?: Record<string, unknown>
  ) {
    super(message);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, { ...options, headers });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    // non-JSON response
  }

  if (!res.ok) {
    throw new ApiError(
      (json.error as string) || `Request failed (${res.status})`,
      res.status,
      json
    );
  }
  return json as T;
}

export const api = {
  health: () =>
    request<{ status: string; aiProvider?: string; bus?: string; wsClients?: number }>('/api/health'),

  signup: (email: string, password: string, name: string) =>
    request<{ token: string; user: UserPublic }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    }),

  login: (email: string, password: string) =>
    request<{ token: string; user: UserPublic }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  me: () => request<{ user: UserPublic }>('/api/auth/me'),

  getMatches: () => request<{ matches: MatchSummary[] }>('/api/matches'),

  getMatchDetail: (id: string) => request<{ match: MatchDetail }>(`/api/matches/${encodeURIComponent(id)}`),

  getBallsSince: (id: string, since = 0) =>
    request<{ balls: BallEvent[]; lastSeq: number }>(
      `/api/matches/${encodeURIComponent(id)}/balls?since=${since}`
    ),

  getSummaries: (id: string) =>
    request<{ summaries: InningsSummaryData[] }>(`/api/matches/${encodeURIComponent(id)}/summary`),

  submitPrediction: (id: string, innings: number, over: number, bucket: PredictionBucket) =>
    request<{ prediction: PredictionRecord }>(`/api/matches/${encodeURIComponent(id)}/predictions`, {
      method: 'POST',
      body: JSON.stringify({ innings, over, bucket }),
    }),

  getMyPredictions: (id: string) =>
    request<{ predictions: PredictionRecord[] }>(
      `/api/matches/${encodeURIComponent(id)}/predictions/me`
    ),

  getPredictionDistribution: (id: string, innings: number, over: number) =>
    request<{ distribution: PredictionDistribution }>(
      `/api/matches/${encodeURIComponent(id)}/predictions/distribution?innings=${innings}&over=${over}`
    ),

  getLeaderboard: (id: string) =>
    request<{ leaderboard: LeaderboardEntry[] }>(
      `/api/matches/${encodeURIComponent(id)}/leaderboard`
    ),

  getChat: (id: string) =>
    request<{ messages: ChatMessage[] }>(`/api/matches/${encodeURIComponent(id)}/chat`),

  sendChat: (id: string, text: string) =>
    request<{ message: ChatMessage }>(`/api/matches/${encodeURIComponent(id)}/chat`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  askMatch: (id: string, question: string) =>
    request<{
      answer: string;
      grounded: boolean;
      refused: boolean;
      provider: string;
      sources: string[];
    }>(`/api/matches/${encodeURIComponent(id)}/ask`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),

  simulate: (
    id: string,
    action: 'ball' | 'dot' | 'four' | 'six' | 'wicket' | 'wide' | 'noball' | 'pause' | 'resume' | 'reset' = 'ball'
  ) =>
    request<{ ok: boolean; ball?: BallEvent; match?: MatchSummary }>(
      `/api/matches/${encodeURIComponent(id)}/simulate`,
      {
        method: 'POST',
        body: JSON.stringify({ action }),
      }
    ),

  getVapidKey: () => request<{ enabled: boolean; publicKey: string | null }>('/api/notifications/vapid-public-key'),

  subscribePush: (sub: PushSubscriptionJSON) =>
    request<{ ok: boolean; serverPushEnabled: boolean }>('/api/notifications/subscribe', {
      method: 'POST',
      body: JSON.stringify(sub),
    }),
};
