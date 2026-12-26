import { EventEmitter } from 'node:events';
import { Redis } from 'ioredis';
import type { WsServerMessage } from '../../../shared/types.js';
import { config } from '../config.js';

export interface EventBus {
  readonly mode: 'local' | 'redis';
  publish(matchId: string, event: WsServerMessage): Promise<void>;
  subscribe(handler: (matchId: string, event: WsServerMessage) => void): Promise<void>;
  close(): Promise<void>;
}

const CHANNEL_PREFIX = 'krikbuzz:match:';

export class LocalEventBus implements EventBus {
  readonly mode = 'local' as const;
  private emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(100);
  }

  async publish(matchId: string, event: WsServerMessage): Promise<void> {
    this.emitter.emit('event', matchId, event);
  }

  async subscribe(handler: (matchId: string, event: WsServerMessage) => void): Promise<void> {
    this.emitter.on('event', handler);
  }

  async close(): Promise<void> {
    this.emitter.removeAllListeners();
  }
}

export class RedisEventBus implements EventBus {
  readonly mode = 'redis' as const;
  private pub: Redis;
  private sub: Redis;
  private handlers: Array<(matchId: string, event: WsServerMessage) => void> = [];

  constructor(redisUrl: string) {
    this.pub = new Redis(redisUrl, { maxRetriesPerRequest: 3, lazyConnect: true });
    this.sub = new Redis(redisUrl, { maxRetriesPerRequest: 3, lazyConnect: true });
  }

  async connect(): Promise<void> {
    await Promise.all([this.pub.connect(), this.sub.connect()]);
    this.sub.on('pmessage', (_pattern, channel, raw) => {
      if (!channel.startsWith(CHANNEL_PREFIX)) return;
      const matchId = channel.slice(CHANNEL_PREFIX.length);
      try {
        const event = JSON.parse(raw) as WsServerMessage;
        for (const handler of this.handlers) {
          handler(matchId, event);
        }
      } catch (err) {
        console.error('[RedisEventBus] Failed to parse message:', err);
      }
    });
    await this.sub.psubscribe(`${CHANNEL_PREFIX}*`);
    console.log(`[RedisEventBus] Connected and subscribed to ${CHANNEL_PREFIX}*`);
  }

  async publish(matchId: string, event: WsServerMessage): Promise<void> {
    await this.pub.publish(`${CHANNEL_PREFIX}${matchId}`, JSON.stringify(event));
  }

  async subscribe(handler: (matchId: string, event: WsServerMessage) => void): Promise<void> {
    this.handlers.push(handler);
  }

  async close(): Promise<void> {
    await Promise.allSettled([this.pub.quit(), this.sub.quit()]);
  }
}

export async function createEventBus(): Promise<EventBus> {
  if (config.redisUrl) {
    try {
      const bus = new RedisEventBus(config.redisUrl);
      await bus.connect();
      return bus;
    } catch (err) {
      console.warn('[EventBus] Redis connection failed, falling back to LocalEventBus:', err);
    }
  }
  return new LocalEventBus();
}
