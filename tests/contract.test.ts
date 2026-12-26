import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import WebSocket from 'ws';
import { createDatabase } from '../server/src/db/index.js';
import { Repository } from '../server/src/db/queries.js';
import { LocalEventBus } from '../server/src/bus/index.js';
import { MatchSimulator } from '../server/src/cricket/simulator.js';
import { WebSocketHub } from '../server/src/ws/hub.js';
import { createApp } from '../server/src/app.js';
import { config } from '../server/src/config.js';
import type { WsServerMessage } from '../shared/types.js';

let server: http.Server;
let baseUrl: string;
let wsBaseUrl: string;
let hub: WebSocketHub;
let bus: LocalEventBus;
let simulator: MatchSimulator;

let fanToken: string;
let fan2Token: string;
let adminToken: string;

async function jsonReq(path: string, init: RequestInit = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...((init.headers as Record<string, string>) || {}),
    },
  });
  const body = (await res.json()) as Record<string, unknown>;
  return { status: res.status, body };
}

before(async () => {
  const db = createDatabase(':memory:');
  const repo = new Repository(db);
  bus = new LocalEventBus();
  simulator = new MatchSimulator('demo', repo, bus);
  const simulators = new Map([['demo', simulator]]);
  const app = createApp({ repo, simulators, bus, getConnectedClients: () => hub.getConnectedCount() });
  server = http.createServer(app);
  hub = new WebSocketHub(server, repo, bus);

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
  wsBaseUrl = `ws://127.0.0.1:${addr.port}`;
});

after(async () => {
  simulator.stop();
  hub.close();
  await bus.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('Krikbuzz Live contract & load tests', () => {
  it('GET /api/health returns { status: "ok" }', async () => {
    const res = await jsonReq('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
  });

  it('Auth signup, login, and server-side role enforcement', async () => {
    // Signup ignores client-supplied role:"admin"
    const s1 = await jsonReq('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email: 'fan1@test.com', password: 'Password123', name: 'Fan One', role: 'admin' }),
    });
    assert.equal(s1.status, 201);
    assert.equal((s1.body.user as { role: string }).role, 'fan');
    fanToken = s1.body.token as string;

    const s2 = await jsonReq('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email: 'fan2@test.com', password: 'Password123', name: 'Fan Two' }),
    });
    assert.equal(s2.status, 201);
    fan2Token = s2.body.token as string;

    // Duplicate email rejected
    const dup = await jsonReq('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email: 'fan1@test.com', password: 'Password123', name: 'Dup' }),
    });
    assert.equal(dup.status, 409);

    // Admin login succeeds
    const adminLogin = await jsonReq('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: config.adminEmail, password: config.adminPassword }),
    });
    assert.equal(adminLogin.status, 200);
    assert.equal((adminLogin.body.user as { role: string }).role, 'admin');
    adminToken = adminLogin.body.token as string;

    // Simulate is admin-only
    const noAuth = await jsonReq('/api/matches/demo/simulate', { method: 'POST' });
    assert.equal(noAuth.status, 401);

    const fanSim = await jsonReq('/api/matches/demo/simulate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
    });
    assert.equal(fanSim.status, 403);
  });

  it('Predictions: lock check, no duplicates, scoring after over, and leaderboard', async () => {
    // Predict over 1 before any ball is bowled
    const p1 = await jsonReq('/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: 1, over: 1, bucket: '11+' }),
    });
    assert.equal(p1.status, 201);

    // Double prediction rejected
    const p1Dup = await jsonReq('/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: 1, over: 1, bucket: '0-5' }),
    });
    assert.equal(p1Dup.status, 409);

    // Second fan predicts 6-10
    const p2 = await jsonReq('/api/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fan2Token}` },
      body: JSON.stringify({ innings: 1, over: 1, bucket: '6-10' }),
    });
    assert.equal(p2.status, 201);

    // Admin simulates 6 legal balls: 4 + 6 + 4 + 0 + 0 + 0 = 14 runs (bucket 11+)
    const actions = ['four', 'six', 'four', 'dot', 'dot', 'dot'];
    for (let i = 0; i < actions.length; i++) {
      const sim = await jsonReq('/api/matches/demo/simulate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ action: actions[i] }),
      });
      assert.equal(sim.status, 200);

      // Once over 1 has started (after ball 1), predicting over 1 must be locked (409)
      if (i === 0) {
        const locked = await jsonReq('/api/matches/demo/predictions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${fan2Token}` },
          body: JSON.stringify({ innings: 1, over: 1, bucket: '0-5' }),
        });
        assert.equal(locked.status, 409);
      }
    }

    // Check live crowd poll distribution for innings 1, over 1
    const dist = await jsonReq('/api/matches/demo/predictions/distribution?innings=1&over=1');
    assert.equal(dist.status, 200);
    const distData = dist.body.distribution as { total: number; counts: Record<string, number> };
    assert.equal(distData.total, 2);
    assert.equal(distData.counts['11+'], 1);
    assert.equal(distData.counts['6-10'], 1);

    // Check leaderboard: fan1 exact (11+) => 10 pts, fan2 adjacent (6-10) => 3 pts
    const lb = await jsonReq('/api/matches/demo/leaderboard');
    assert.equal(lb.status, 200);
    const entries = lb.body.leaderboard as Array<{ name: string; points: number; rank: number }>;
    assert.equal(entries[0].name, 'Fan One');
    assert.equal(entries[0].points, 10);
    assert.equal(entries[1].name, 'Fan Two');
    assert.equal(entries[1].points, 3);
  });

  it('GET /api/matches & /api/matches/:id/balls?since=<seq> returns missed balls in order', async () => {
    const matches = await jsonReq('/api/matches');
    assert.equal(matches.status, 200);
    assert.ok((matches.body.matches as Array<{ id: string }>).some((m) => m.id === 'demo'));

    const ballsRes = await jsonReq('/api/matches/demo/balls?since=3');
    assert.equal(ballsRes.status, 200);
    const balls = ballsRes.body.balls as Array<{ seq: number }>;
    assert.deepEqual(
      balls.map((b) => b.seq),
      [4, 5, 6]
    );
  });

  it('WebSocket fan-out reaches 50 concurrent clients within 1 second', async () => {
    const CLIENT_COUNT = 50;
    const sockets: WebSocket[] = [];
    const receivedAt = new Map<number, number>();
    let targetSeq = 0;

    await Promise.all(
      Array.from({ length: CLIENT_COUNT }, (_, idx) => {
        return new Promise<void>((resolve, reject) => {
          const ws = new WebSocket(`${wsBaseUrl}/ws?matchId=demo`);
          sockets.push(ws);
          ws.on('message', (raw) => {
            const msg = JSON.parse(raw.toString()) as WsServerMessage;
            if (msg.type === 'connected') resolve();
            if (msg.type === 'ball' && (targetSeq === 0 || msg.seq === targetSeq)) {
              if (!receivedAt.has(idx)) receivedAt.set(idx, Date.now());
            }
          });
          ws.on('error', reject);
        });
      })
    );

    const start = Date.now();
    const sim = await jsonReq('/api/matches/demo/simulate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ action: 'six' }),
    });
    assert.equal(sim.status, 200);
    targetSeq = (sim.body.ball as { seq: number }).seq;

    // Wait up to 1s for all 50 clients to receive the exact live ball
    const deadline = start + 1000;
    while (receivedAt.size < CLIENT_COUNT && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 15));
    }

    const elapsedMs = Date.now() - start;
    for (const ws of sockets) ws.close();

    assert.equal(receivedAt.size, CLIENT_COUNT, `Expected all 50 clients to receive ball #${targetSeq}, got ${receivedAt.size}`);
    assert.ok(elapsedMs < 1000, `Fan-out took ${elapsedMs}ms (must be < 1000ms)`);
  });

  it('WebSocket reconnect with ?since=<seq> replays every missed ball in order before live ones', async () => {
    const seqs: number[] = [];
    const ws = new WebSocket(`${wsBaseUrl}/ws?matchId=demo&since=2`);

    await new Promise<void>((resolve, reject) => {
      ws.on('message', (raw) => {
        const msg = JSON.parse(raw.toString()) as WsServerMessage;
        if (msg.type === 'ball') seqs.push(msg.seq);
        if (msg.type === 'replay_complete') resolve();
      });
      ws.on('error', reject);
    });
    ws.close();

    // Balls 3, 4, 5, 6, 7 should have been replayed in exact ascending order
    assert.deepEqual(seqs, [3, 4, 5, 6, 7]);
  });

  it('Chat enforces AI moderation (HTTP 422) and rate limit (5 per 10s -> HTTP 429)', async () => {
    // Moderation blocks abuse with 422
    const bad = await jsonReq('/api/matches/demo/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ text: 'You are a stupid bastard' }),
    });
    assert.equal(bad.status, 422);

    // 5 valid messages succeed, 6th returns 429
    for (let i = 1; i <= 5; i++) {
      const ok = await jsonReq('/api/matches/demo/chat', {
        method: 'POST',
        headers: { Authorization: `Bearer ${fan2Token}` },
        body: JSON.stringify({ text: `Cheer message ${i}!` }),
      });
      assert.equal(ok.status, 201);
    }
    const limited = await jsonReq('/api/matches/demo/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fan2Token}` },
      body: JSON.stringify({ text: 'Too fast!' }),
    });
    assert.equal(limited.status, 429);
  });

  it('Ask the match returns grounded stats and refuses unanswerable questions', async () => {
    const ok = await jsonReq('/api/matches/demo/ask', {
      method: 'POST',
      body: JSON.stringify({ question: 'Who is the top scorer?' }),
    });
    assert.equal(ok.status, 200);
    assert.match(ok.body.answer as string, /runs/);
    assert.equal(ok.body.refused, false);

    const refused = await jsonReq('/api/matches/demo/ask', {
      method: 'POST',
      body: JSON.stringify({ question: 'What is the ticket price for this match?' }),
    });
    assert.equal(refused.status, 200);
    assert.equal(refused.body.refused, true);
  });
});
