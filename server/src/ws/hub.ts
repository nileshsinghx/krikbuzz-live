import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type { BallEvent, WsServerMessage } from '../../../shared/types.js';
import type { Repository } from '../db/queries.js';
import type { EventBus } from '../bus/index.js';

interface ClientState {
  ws: WebSocket;
  matchId: string;
  lastSentSeq: number;
  replaying: boolean;
  buffer: WsServerMessage[];
  alive: boolean;
}

export class WebSocketHub {
  private wss: WebSocketServer;
  private rooms = new Map<string, Set<ClientState>>();
  private heartbeatTimer: NodeJS.Timeout;

  constructor(
    server: HttpServer,
    private repo: Repository,
    private bus: EventBus
  ) {
    this.wss = new WebSocketServer({ server, path: '/ws' });

    this.wss.on('connection', (ws, req) => {
      this.handleConnection(ws, req.url || '/ws');
    });

    // Subscribe once to EventBus and fan out to all local WS clients in the room
    void this.bus.subscribe((matchId, event) => {
      this.broadcastToRoom(matchId, event);
    });

    // Keep-alive ping every 30s to clean up dead sockets quickly
    this.heartbeatTimer = setInterval(() => {
      for (const clients of this.rooms.values()) {
        for (const client of clients) {
          if (!client.alive) {
            client.ws.terminate();
            clients.delete(client);
            continue;
          }
          client.alive = false;
          if (client.ws.readyState === WebSocket.OPEN) {
            client.ws.ping();
          }
        }
      }
    }, 30000);
  }

  private handleConnection(ws: WebSocket, rawUrl: string): void {
    const url = new URL(rawUrl, 'http://localhost');
    const matchId = url.searchParams.get('matchId') || 'demo';
    const sinceRaw = url.searchParams.get('since');
    const sinceParsed = sinceRaw !== null ? Number.parseInt(sinceRaw, 10) : NaN;
    const hasSince = Number.isFinite(sinceParsed) && sinceParsed >= 0;
    const sinceSeq = hasSince ? sinceParsed : 0;

    const match = this.repo.getMatchSummary(matchId);
    if (!match) {
      this.sendJson(ws, { type: 'error', message: `Match "${matchId}" not found` });
      ws.close(1008, 'Match not found');
      return;
    }

    const client: ClientState = {
      ws,
      matchId,
      lastSentSeq: sinceSeq,
      replaying: true,
      buffer: [],
      alive: true,
    };

    let room = this.rooms.get(matchId);
    if (!room) {
      room = new Set();
      this.rooms.set(matchId, room);
    }
    room.add(client);
    this.broadcastViewerCount(matchId);

    ws.on('pong', () => {
      client.alive = true;
    });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString()) as { type?: string; clientTs?: number };
        if (msg.type === 'ping') {
          this.sendJson(ws, { type: 'pong', ts: Date.now(), clientTs: msg.clientTs });
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on('close', () => {
      room?.delete(client);
      if (room && room.size === 0) {
        this.rooms.delete(matchId);
      }
      this.broadcastViewerCount(matchId);
    });

    ws.on('error', () => {
      room?.delete(client);
      this.broadcastViewerCount(matchId);
    });

    // Notify client immediately
    this.sendJson(ws, {
      type: 'connected',
      matchId,
      lastSeq: match.lastSeq,
      replaying: hasSince,
      serverTime: new Date().toISOString(),
    });

    // Race-free replay: buffer any live events arriving during DB read,
    // send all missed balls strictly in ascending seq order, then flush buffer deduplicating by seq.
    try {
      const missedBalls: BallEvent[] = hasSince
        ? this.repo.getBallsSince(matchId, sinceSeq, 1000)
        : [];

      for (const ball of missedBalls) {
        if (ball.seq > client.lastSentSeq) {
          this.sendJson(ws, { type: 'ball', ...ball });
          client.lastSentSeq = ball.seq;
        }
      }

      if (hasSince) {
        this.sendJson(ws, {
          type: 'replay_complete',
          matchId,
          replayedCount: missedBalls.length,
          lastSeq: client.lastSentSeq,
        });
      } else {
        // Sync baseline to latest seq for fresh listeners
        client.lastSentSeq = match.lastSeq;
      }

      // Send current match summary snapshot
      this.sendJson(ws, { type: 'match_state', matchId, match });

      // Flush any live events buffered during replay
      const buffered = client.buffer.splice(0);
      client.replaying = false;
      for (const evt of buffered) {
        this.deliverToClient(client, evt);
      }
    } catch (err) {
      console.error('[WebSocketHub] Replay failed:', err);
      client.replaying = false;
    }
  }

  private broadcastToRoom(matchId: string, event: WsServerMessage): void {
    const room = this.rooms.get(matchId);
    if (!room || room.size === 0) return;

    // Serialize once for all non-replaying clients (fast fan-out at scale!)
    const serialized = JSON.stringify(event);

    for (const client of room) {
      if (client.ws.readyState !== WebSocket.OPEN) {
        room.delete(client);
        continue;
      }
      if (client.replaying) {
        client.buffer.push(event);
        continue;
      }
      if (event.type === 'ball') {
        if (event.seq <= client.lastSentSeq) continue;
        client.lastSentSeq = event.seq;
      }
      client.ws.send(serialized);
    }
  }

  private deliverToClient(client: ClientState, event: WsServerMessage): void {
    if (client.ws.readyState !== WebSocket.OPEN) return;
    if (event.type === 'ball') {
      if (event.seq <= client.lastSentSeq) return;
      client.lastSentSeq = event.seq;
    }
    this.sendJson(client.ws, event);
  }

  private sendJson(ws: WebSocket, payload: WsServerMessage): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  private broadcastViewerCount(matchId: string): void {
    const count = this.getConnectedCount(matchId);
    // Emit straight to local room immediately for instant UI responsiveness
    this.broadcastToRoom(matchId, { type: 'viewers', matchId, count });
  }

  getConnectedCount(matchId?: string): number {
    if (matchId) return this.rooms.get(matchId)?.size ?? 0;
    let total = 0;
    for (const room of this.rooms.values()) total += room.size;
    return total;
  }

  close(): void {
    clearInterval(this.heartbeatTimer);
    this.wss.close();
  }
}
