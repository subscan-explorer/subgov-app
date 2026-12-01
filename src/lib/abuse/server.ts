import "server-only";
import { isIP } from "node:net";
import { headers } from "next/headers";
import { ProtectionError } from "./core";
import { QueryLimiter } from "./limiter";

type Scope = "action" | "upstream";

// Share admission across server bundles/HMR in this process, not across Node workers or replicas.
const state = globalThis as typeof globalThis & { subgovQueryProtection?: {
  limiters?: Partial<Record<Scope, QueryLimiter>>; reportedModes?: Partial<Record<Scope, boolean>>; metrics: Record<string, number>; lastReport: number;
} };
const shared = state.subgovQueryProtection ??= { metrics: {}, lastReport: Date.now() };
export function mode(scope: Scope): "off" | "observe" | "enforce" {
  const override = scope === "action" ? process.env.SUBGOV_ACTION_MODE : process.env.SUBGOV_UPSTREAM_MODE;
  const value = override ?? process.env.SUBGOV_ABUSE_MODE ?? "off";
  if (value !== "off" && value !== "observe" && value !== "enforce") throw new ProtectionError("unavailable");
  const reported = shared.reportedModes ??= {};
  if (!reported[scope]) {
    console.info(JSON.stringify({ event: "subgov_abuse_mode", scope, mode: value }));
    reported[scope] = true;
  }
  return value;
}
function setting(name: string, fallback: number) {
  return Number(process.env[name] ?? fallback);
}
function limiter(scope: Scope) {
  const limiters = shared.limiters ??= {};
  // Each layer owns its configuration: a disabled layer's settings cannot break the enabled one.
  return limiters[scope] ??= new QueryLimiter({
    actionRate: scope === "action" ? setting("SUBGOV_ACTION_RATE", 240) : 240,
    actionBurst: scope === "action" ? setting("SUBGOV_ACTION_BURST", 120) : 120,
    upstreamRate: scope === "upstream" ? setting("SUBGOV_UPSTREAM_RATE", 1500) : 1500,
    upstreamBurst: scope === "upstream" ? setting("SUBGOV_UPSTREAM_BURST", 50) : 50,
    concurrency: scope === "upstream" ? setting("SUBGOV_UPSTREAM_CONCURRENCY", 32) : 32,
  });
}
// Fixed metric names only: never log IPs, addresses, queries, URLs or credentials.
export function metric(name: string, count = 1) {
  shared.metrics[name] = (shared.metrics[name] ?? 0) + count;
  if (Date.now() - shared.lastReport >= 60_000) {
    console.info(JSON.stringify({ event: "subgov_abuse", intervalMs: Date.now() - shared.lastReport, counters: { ...shared.metrics } }));
    for (const key of Object.keys(shared.metrics)) delete shared.metrics[key];
    shared.lastReport = Date.now();
  }
}
export async function actionBudget(cost: number) {
  const policy = mode("action");
  if (policy === "off") return;
  const header = process.env.SUBGOV_TRUSTED_IP_HEADER;
  // Only a single IP from an explicitly trusted, ingress-overwritten header. No forwarding lists.
  const candidate = header ? (await headers()).get(header)?.trim() : undefined;
  const identity = candidate && isIP(candidate) ? candidate : "unknown";
  if (identity === "unknown") metric("unknown_client");
  try {
    const wait = limiter("action").action(identity, cost, policy === "observe");
    metric(wait ? "action_would_limit" : "action_admitted");
  } catch (error) {
    metric("action_denied");
    throw error;
  }
}
/** Each actual HTTP attempt, including retries and SSR cache misses, is admitted separately. */
export async function upstreamBudget() {
  const policy = mode("upstream");
  if (policy === "off") return async () => {};
  try {
    const admission = limiter("upstream").upstreamRequest(policy === "observe");
    metric(admission.wait ? "upstream_would_limit" : "upstream_admitted");
    return async () => admission.release();
  } catch (error) {
    metric("upstream_denied");
    throw error;
  }
}
