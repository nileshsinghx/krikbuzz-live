# Krikbuzz Live · Architecture

## System Diagram

```mermaid
flowchart LR
  subgraph Clients["Web Clients (React 19 PWA)"]
    C1["Mobile Fan (WS + SW Cache)"]
    C2["Desktop Fan (WS + Voice Ask)"]
    C3["Admin Console (Simulate)"]
  end

  LB["nginx LB / Reverse Proxy"]
  C1 & C2 & C3 -->|HTTPS + WSS /ws| LB

  subgraph Cluster["Stateless API + WebSocket Nodes"]
    API1["API / WS Hub #1\n(Express + ws + Simulator)"]
    API2["API / WS Hub #2\n(Express + ws)"]
  end

  LB --> API1
  LB --> API2

  REDIS[("Redis Pub/Sub\nkrikbuzz:match:*")]
  API1 <-->|Publish / Subscribe| REDIS
  API2 <-->|Publish / Subscribe| REDIS

  DB[("SQLite WAL\n(users, matches, balls,\npredictions, chat, summaries)")]
  API1 --> DB
  API2 --> DB

  LLM["AI Adapter\n(Gemini / Groq / OpenRouter / OpenAI\n+ Deterministic Grounded Fallback)"]
  API1 -.->|Async Commentary, Q&A, Mod, Summary| LLM
  API2 -.->|Q&A, Mod| LLM
```

## Data Model

All entities are persisted in SQLite (`node:sqlite`, WAL mode enabled, foreign keys enforced):

- **`users`**: `id`, `email (UNIQUE)`, `password_hash` (`salt:scrypt`), `name`, `role ('fan'|'admin')`, `created_at`
- **`matches`**: `id`, `title`, `venue`, `format`, `overs_per_innings`, `status`, `team_a_*`, `team_b_*`, `round`, `innings`, `last_seq`, `result_text`, `paused`, `updated_at`
- **`balls`**: `PK (match_id, seq)`, `round`, `innings`, `over_num`, `ball_in_over`, `is_legal`, `runs`, `bat_runs`, `extras`, `extra_type`, `is_wicket`, `wicket_type`, `batter`, `dismissed_batter`, `bowler`, `non_striker`, `label`, `commentary`, `score_json`, `created_at`
  - Indexed on `(match_id, seq)` for fast replay and `(match_id, round, innings, seq)` for scoreboard computation.
- **`predictions`**: `id`, `match_id`, `round`, `user_id`, `innings`, `over_num`, `bucket`, `status ('pending'|'scored')`, `actual_runs`, `actual_bucket`, `points_awarded`
  - `UNIQUE (match_id, round, user_id, innings, over_num)` enforces one prediction per fan per over at the database layer.
- **`chat_messages`**: `id`, `match_id`, `user_id`, `user_name`, `user_role`, `text`, `created_at`
- **`innings_summaries`**: `PK (match_id, round, innings)`, `summary`, `highlights_json`, stats
- **`push_subscriptions`**: `endpoint (PK)`, `user_id`, `p256dh`, `auth`, `created_at`

## Key Walkthrough Design Decisions

### 1. How a reconnecting fan gets missed balls (Zero gaps, zero duplicates)
1. Every delivery is persisted with a **strictly monotonically increasing `seq`** per match — even when the demo match loops to a new `round`, `seq` never resets.
2. On reconnect, the client opens `/ws?matchId=demo&since=<lastSeq>`.
3. In `WebSocketHub.handleConnection`:
   - The client joins the room with `replaying = true`.
   - Any live events broadcast during the DB query are pushed into the client's in-memory `buffer`.
   - The hub queries `SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC`.
   - Every missed ball is sent in order, updating `client.lastSentSeq`.
   - The hub emits `replay_complete`, then flushes `client.buffer`, deduplicating any ball with `seq <= client.lastSentSeq`.
4. The client also persists its latest scoreboard snapshot to `localStorage` and caches shell assets via `sw.js`, so it stays readable offline and catches up automatically on reconnect.

### 2. How we stop the AI from inventing stats
1. **Source of truth**: All match statistics (score, overs from legal balls only, run rate, batter/bowler figures, boundaries, extras, fall of wickets) are computed deterministically from stored DB rows — never from LLM memory.
2. **Non-blocking commentary**: Commentary runs asynchronously *after* the ball is saved and broadcast over WS, receiving only that single ball's JSON.
3. **Out-of-scope refusal**: Questions about weather, ticket prices, salaries, historical tournaments, etc. are explicitly refused by the guardrail before hitting an LLM.
4. **Post-generation numeric verifier (`extractNumbers` / `collectAllowedNumbers`)**: Every numeric token in the LLM's commentary, Q&A answer, or innings summary is validated against the exact set of numbers present in the source JSON (plus numbers echoed from the user's question). If any invented number appears, the output is rejected and replaced with the deterministic grounded response.

### 3. What breaks first at 100,000 concurrent fans (and how to fix it)
1. **Single-node SQLite write lock & read amplification**:
   - *Fix*: Move to **PostgreSQL** (with read replicas) for users/predictions/chat, and serve hot match state & replay windows (`since=<seq>`) from **Redis Streams / Sorted Sets** in memory rather than querying disk on every reconnect storm.
2. **Single-process WebSocket memory & event-loop saturation**:
   - *Fix*: Run a fleet of stateless WS edge pods (each handling ~10–25k connections with tuned OS `ulimit -n` and TCP buffers) fanned out via **Redis Cluster pub/sub** (or NATS/Kafka). Pre-serialize each ball JSON once per room (already done in `WebSocketHub.broadcastToRoom`) and batch sends when needed.
3. **Reconnect thundering herd after a network blip or wicket**:
   - *Fix*: Add **jittered exponential backoff** on client reconnects, cap per-connection replay size with pagination to `GET /api/matches/:id/balls?since=...`, and cache replay chunks at a CDN/edge layer.
4. **LLM rate limits / latency spikes**:
   - *Fix*: Generate commentary and innings summaries **once per ball/innings** inside the simulator worker (never per fan), cache repeated `/ask` questions for the current `seq` in Redis, and keep deterministic fallback hot.

### 4. Trade-offs Made
- **SQLite (`node:sqlite`) over Postgres by default**: Zero external dependency setup, single-file persistence, WAL mode, sub-millisecond reads for evaluation/demo, while keeping SQL queries cleanly isolated in `server/src/db/queries.ts` so swapping to Postgres takes a single repository implementation.
- **Native `ws` over Socket.IO**: Matches the exact `/ws?matchId=<id>&since=<seq>` contract with minimal framing overhead and full compatibility with standard WebSocket clients.
- **Two-layer moderation**: Fast rule/leetspeak check runs before optional LLM classification to guarantee sub-millisecond abuse blocking even without external AI keys.
