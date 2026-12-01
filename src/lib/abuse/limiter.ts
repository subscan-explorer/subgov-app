import { ProtectionError } from "./core";

type Bucket = { tokens: number; time: number };
export type Limits = { actionRate: number; actionBurst: number; upstreamRate: number; upstreamBurst: number; concurrency: number };

/** Synchronous admission is atomic within one JS process; budgets are NOT shared across replicas. */
export class QueryLimiter {
  private readonly clients = new Map<string, Bucket>();
  private upstream: Bucket;
  private active = 0;
  private nextSweep = 0;
  private readonly limits: Limits;
  private readonly now: () => number;
  private readonly maxClients: number;

  constructor(limits: Limits, now = () => performance.now(), maxClients = 4096) {
    for (const value of Object.values(limits)) {
      if (!Number.isSafeInteger(value) || value < 1 || value > 1_000_000) throw new ProtectionError("unavailable");
    }
    this.limits = limits;
    this.now = now;
    this.maxClients = maxClients;
    this.upstream = { tokens: limits.upstreamBurst, time: now() };
  }
  private available(bucket: Bucket, rate: number, capacity: number, now: number) {
    return Math.min(capacity, bucket.tokens + Math.max(0, now - bucket.time) * rate / 60_000);
  }
  private consume(bucket: Bucket, rate: number, capacity: number, cost: number, observe: boolean) {
    const now = this.now();
    const tokens = this.available(bucket, rate, capacity, now);
    const wait = Math.max(0, Math.ceil((cost - tokens) * 60 / rate));
    if (wait && !observe) throw new ProtectionError("limited", wait);
    bucket.tokens = Math.max(0, tokens - cost);
    bucket.time = now;
    return wait;
  }
  action(client: string, cost: number, observe = false) {
    const now = this.now();
    const { actionRate, actionBurst } = this.limits;
    // Remove only fully replenished idle buckets: evicting active buckets would reset their quotas.
    if (now >= this.nextSweep) {
      const idle = actionBurst * 60_000 / actionRate;
      for (const [key, bucket] of this.clients) if (now - bucket.time >= idle) this.clients.delete(key);
      this.nextSweep = now + 1000;
    }
    let bucket = this.clients.get(client);
    if (!bucket) {
      // Bound memory under rotating-IP traffic. Do not evict another client's active quota.
      if (this.clients.size >= this.maxClients) throw new ProtectionError("limited", 30);
      bucket = { tokens: actionBurst, time: now };
      this.clients.set(client, bucket);
    }
    return this.consume(bucket, actionRate, actionBurst, cost, observe);
  }
  upstreamRequest(observe = false) {
    const { upstreamRate, upstreamBurst, concurrency } = this.limits;
    const busy = this.active >= concurrency;
    if (busy && !observe) throw new ProtectionError("limited", 1);
    const wait = this.consume(this.upstream, upstreamRate, upstreamBurst, 1, observe);
    this.active++;
    let released = false;
    return {
      wait: Math.max(wait, busy ? 1 : 0),
      release: () => { if (!released) { released = true; this.active--; } },
    };
  }
}
