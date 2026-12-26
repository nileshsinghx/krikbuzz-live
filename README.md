# Krikbuzz Live

A real-time, mobile-first cricket match centre built with **React 19 + Vite + Tailwind CSS**, **Node.js + Express + native WebSockets (`ws`)**, **SQLite (`node:sqlite`, WAL mode)**, optional **Redis pub/sub** for multi-instance fan-out, and **grounded AI** (Gemini / Groq / OpenRouter / OpenAI with deterministic fallback).

## Feature Status

| Req | Feature | Status | Notes |
| --- | --- | --- | --- |
| M1 | Auth & Roles (`fan`, `admin`) | ✅ Done | `scrypt` salted hashes, HMAC-SHA256 JWTs, server-side role checks (`signup` always creates `fan`) |
| M2 | Live Feed & Data Model | ✅ Done | Monotonic `seq`, legal-ball-only overs, accurate run rate, batters/bowlers/FoW/extras |
| M3 | Realtime WS + Replay | ✅ Done | Native `/ws?matchId=<id>&since=<seq>`, race-free buffer+dedup replay, tested with 50 clients < 1s |
| M4 | Over Predictions & Leaderboard | ✅ Done | Buckets `0-5`, `6-10`, `11+`, locked when over starts, DB unique constraint, 10/3/0 scoring |
| M5 | Moderated Fan Chat | ✅ Done | Realtime WS chat, 5 msgs / 10s sliding-window rate limit (`429`), AI + rule moderation (`422`) |
| M6a | Async AI Ball Commentary | ✅ Done | Never blocks live ball broadcast; grounded strictly in ball JSON with numeric verifier |
| M6b | "Ask the Match" Q&A | ✅ Done | Answers from stored DB stats only; refuses out-of-scope questions; numeric hallucination guard |
| M7 | Product Quality & A11y | ✅ Done | Mobile-first responsive UI, loading/empty/error states, ARIA live score, keyboard tabs |
| G1 | Redis Pub/Sub Scaling | ✅ Done | `RedisEventBus` + `docker-compose.yml` running 2 API/WS instances behind nginx |
| G2 | AI Innings Summary | ✅ Done | 3 grounded highlights emitted and persisted when each innings ends |
| Bonus | PWA Offline Scorecard | ✅ Done | `manifest.webmanifest` + Service Worker (`sw.js`) + `localStorage` snapshot cache |
| Bonus | Wicket Push Notifications | ✅ Done | Web Push subscription endpoint (`VAPID`) + instant Service Worker notifications on wickets |
| Bonus | Voice "Ask the Match" | ✅ Done | Web Speech API mic input + optional speech synthesis read-aloud toggle |
| Extra | Broadcast Analytics & Replay Demo | ✅ Done | Live win probability bar, Manhattan/Worm SVG charts, live crowd poll, 1-click 6s drop & replay tester with WS RTT latency, stadium SFX, and AI grounding proof inspector |

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. (Optional) copy env template
cp .env.example .env

# 3. Build client + server
npm run build

# 4. Run production server (serves API, /ws, and built PWA on port 3001)
npm start
```

Open `http://localhost:3001` in your browser. The always-live `demo` match automatically fires a ball every **2.5 seconds** (looping forever with strictly increasing `seq`).

For frontend hot-reload during development:
```bash
# Terminal 1: API + WS + simulator (port 3001)
npm run dev

# Terminal 2: Vite client (port 5173, proxies /api and /ws)
npm run dev:client
```

## Multi-Instance Scaling (G1)

```bash
docker compose up --build
```
Starts **Redis**, **2 API/WS instances** (`api-1` with simulator enabled, `api-2` consuming via Redis pub/sub), and **nginx** load balancer on `http://localhost:8080`.

## Environment Variables

See [`.env.example`](./.env.example). All AI provider keys are optional — if none is set, Krikbuzz Live uses its deterministic grounded engine so all contract tests and live demos work reliably without external API dependencies.

- Supported LLM providers (first key present wins): `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, `OPENAI_API_KEY`.
- Set `REDIS_URL=redis://localhost:6379` to activate `RedisEventBus`.
- Set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` to enable background Web Push for wickets.

## Demo Test Logins

| Role | Email | Password |
| --- | --- | --- |
| **Admin** | `admin@krikbuzz.live` | `Admin@1234` |
| **Fan** | `fan@krikbuzz.live` | `Fan@1234` |

*(Override via `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `DEMO_FAN_EMAIL`, `DEMO_FAN_PASSWORD` in `.env`.)*

## Required API & WebSocket Contract

- `GET /api/health` → `{ "status": "ok", ... }`
- `POST /api/auth/signup` `{ email, password, name }` → `{ token, user }`
- `POST /api/auth/login` `{ email, password }` → `{ token, user }`
- `GET /api/matches` → `{ matches: [...] }`
- `GET /api/matches/:id/balls?since=<seq>` → `{ balls: [...], lastSeq, since }`
- `WS /ws?matchId=<id>&since=<seq>` → JSON messages with `"type": "ball"` and strictly increasing `"seq"`
- `POST /api/matches/:id/predictions` `{ innings, over, bucket }` (Bearer auth; `0-5`, `6-10`, `11+`)
- `GET /api/matches/:id/leaderboard` → `{ leaderboard: [...] }`
- `POST /api/matches/:id/chat` `{ text }` (Bearer auth; `429` rate limit, `422` moderation)
- `POST /api/matches/:id/ask` `{ question }` → `{ answer, grounded, refused, provider, sources }`
- `POST /api/matches/:id/simulate` (Bearer auth, `admin` only)

## Running Tests

```bash
npm run test:unit      # Cricket math, scoring, moderation, AI grounding guardrails
npm run test:contract  # End-to-end HTTP + WS (50 concurrent clients <1s, reconnect replay)
npm test               # Runs both suites
```

## AI Usage Log

- **Runtime AI inside app**:
  - Ball commentary generation (`server/src/ai/commentary.ts`) — async post-broadcast, numeric-grounded with deterministic fallback.
  - "Ask the match" Q&A (`server/src/ai/qa.ts`) — answers exclusively from computed DB stats, blocks ungrounded numbers, refuses out-of-scope prompts.
  - Fan chat moderation (`server/src/ai/moderation.ts`) — fast rule/leetspeak layer + optional LLM classifier returning HTTP `422`.
  - Innings recap (`server/src/ai/summary.ts`) — 3 grounded highlights when each innings completes.
- **Development assistance**: Used an AI coding assistant to accelerate scaffolding, TypeScript boilerplate, Tailwind styling, and automated test generation; all logic, security constraints, replay race-condition handling, and grounding checks were reviewed and verified with unit and contract tests.
