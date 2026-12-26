import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const projectRoot = fs.existsSync(path.resolve(__dirname, '../../client'))
  ? path.resolve(__dirname, '../..')
  : path.resolve(__dirname, '../../../..');
// Load root .env if present
dotenv.config({ path: path.resolve(projectRoot, '.env') });

function parseIntEnv(key: string, fallback: number): number {
  const raw = process.env[key];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseBoolEnv(key: string, fallback: boolean): boolean {
  const raw = process.env[key];
  if (raw === undefined || raw === '') return fallback;
  return raw.toLowerCase() === 'true' || raw === '1';
}

export const config = {
  port: parseIntEnv('PORT', 3001),
  host: process.env.HOST || '0.0.0.0',
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigin: process.env.CORS_ORIGIN || '*',

  jwtSecret: process.env.JWT_SECRET || 'krikbuzz-dev-secret-change-in-production',
  jwtExpiresInSeconds: parseIntEnv('JWT_EXPIRES_IN_SECONDS', 60 * 60 * 24 * 7),

  adminEmail: (process.env.ADMIN_EMAIL || 'admin@krikbuzz.live').toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || 'Admin@1234',
  demoFanEmail: (process.env.DEMO_FAN_EMAIL || 'fan@krikbuzz.live').toLowerCase(),
  demoFanPassword: process.env.DEMO_FAN_PASSWORD || 'Fan@1234',

  sqlitePath: process.env.SQLITE_PATH
    ? path.resolve(process.env.SQLITE_PATH)
    : path.resolve(projectRoot, 'data/krikbuzz.db'),

  redisUrl: process.env.REDIS_URL || '',

  enableSimulator: parseBoolEnv('ENABLE_SIMULATOR', true),
  ballIntervalMs: parseIntEnv('BALL_INTERVAL_MS', 2500),
  inningsBreakMs: parseIntEnv('INNINGS_BREAK_MS', 5000),
  matchResetDelayMs: parseIntEnv('MATCH_RESET_DELAY_MS', 7000),
  demoOversPerInnings: parseIntEnv('DEMO_OVERS_PER_INNINGS', 6),

  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqModel: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile',
  openRouterApiKey: process.env.OPENROUTER_API_KEY || '',
  openRouterModel: process.env.OPENROUTER_MODEL || 'google/gemini-2.0-flash-001',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  aiTimeoutMs: parseIntEnv('AI_TIMEOUT_MS', 6000),

  vapidPublicKey: process.env.VAPID_PUBLIC_KEY || '',
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY || '',
  vapidSubject: process.env.VAPID_SUBJECT || 'mailto:admin@krikbuzz.live',

  instanceId: process.env.INSTANCE_ID || `inst-${process.pid}`,
};
