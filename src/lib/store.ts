import type { Session } from "./types";

/**
 * Session store.
 * - Local dev / single server → in-memory Map (default).
 * - Vercel/serverless prod → MUST use Redis (instances don't share memory;
 *   the webhook would mark paid on one instance while /api/report reads
 *   another). If UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN are set,
 *   Redis is used automatically.  Setup: npm i @upstash/redis + free DB
 *   at upstash.com.
 */
export interface SessionStore {
  put(s: Session): Promise<void>;
  get(id: string): Promise<Session | null>;
  linkOrder(orderId: string, sessionId: string): Promise<void>;
  sessionIdForOrder(orderId: string): Promise<string | null>;
  markPaid(sessionId: string): Promise<void>;
}

const TTL_SECONDS = 60 * 60 * 24; // 24h — enough to pay + download PDF

class MemoryStore implements SessionStore {
  private sessions = new Map<string, Session>();
  private orderIndex = new Map<string, string>();
  constructor() {
    setInterval(() => {
      const now = Date.now();
      for (const [id, s] of this.sessions) {
        if (now - s.createdAt > TTL_SECONDS * 1000) this.sessions.delete(id);
      }
    }, 5 * 60 * 1000).unref?.();
  }
  async put(s: Session) {
    this.sessions.set(s.id, s);
  }
  async get(id: string) {
    return this.sessions.get(id) ?? null;
  }
  async linkOrder(orderId: string, sessionId: string) {
    this.orderIndex.set(orderId, sessionId);
    const s = this.sessions.get(sessionId);
    if (s) s.razorpayOrderId = orderId;
  }
  async sessionIdForOrder(orderId: string) {
    return this.orderIndex.get(orderId) ?? null;
  }
  async markPaid(sessionId: string) {
    const s = this.sessions.get(sessionId);
    if (s) s.status = "paid";
  }
}

class RedisStore implements SessionStore {
  private redis: any;
  constructor(redis: any) {
    this.redis = redis;
  }
  async put(s: Session) {
    await this.redis.set(`sess:${s.id}`, s, { ex: TTL_SECONDS });
  }
  async get(id: string) {
    return ((await this.redis.get(`sess:${id}`)) as Session | null) ?? null;
  }
  async linkOrder(orderId: string, sessionId: string) {
    await this.redis.set(`order:${orderId}`, sessionId, { ex: TTL_SECONDS });
    const s = await this.get(sessionId);
    if (s) {
      s.razorpayOrderId = orderId;
      await this.put(s);
    }
  }
  async sessionIdForOrder(orderId: string) {
    return ((await this.redis.get(`order:${orderId}`)) as string | null) ?? null;
  }
  async markPaid(sessionId: string) {
    const s = await this.get(sessionId);
    if (s) {
      s.status = "paid";
      await this.put(s);
    }
  }
}

function buildStore(): SessionStore {
  if (
    process.env.UPSTASH_REDIS_REST_URL &&
    process.env.UPSTASH_REDIS_REST_TOKEN
  ) {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { Redis } = require("@upstash/redis");
    return new RedisStore(Redis.fromEnv());
  }
  return new MemoryStore();
}

// Reuse a single instance across hot reloads in dev.
const g = globalThis as unknown as { __store?: SessionStore };
export const store: SessionStore = g.__store ?? (g.__store = buildStore());