/** Safe errors may cross the Server Action boundary; never return infrastructure/upstream details. */
export class ProtectionError extends Error {
  readonly code: "limited" | "unavailable" | "invalid";
  readonly retryAfter: number;
  constructor(code: "limited" | "unavailable" | "invalid", retryAfter = 30) {
    super(code === "invalid" ? "Invalid query parameters." : code === "limited"
      ? `Too many queries. Please try again in ${retryAfter} seconds.`
      : "Queries are temporarily unavailable. Please try again shortly.");
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

export function rethrowProtection(error: unknown): void {
  if (error instanceof ProtectionError) throw error;
}

export function integer(value: unknown, max = 0x7fffffff): asserts value is number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > max) throw new ProtectionError("invalid", 0);
}
export function text(value: unknown, max: number): asserts value is string {
  if (typeof value !== "string" || !value.length || value.length > max) throw new ProtectionError("invalid", 0);
}
export function batch<T>(value: unknown, max: number, validate: (item: unknown) => void): T[] {
  if (!Array.isArray(value) || value.length > max) throw new ProtectionError("invalid", 0);
  for (const item of value) validate(item);
  return [...new Set(value)] as T[];
}

/** Bounded workers preserve result order and partial upstream failures, but never hide throttling. */
export async function settledMap<T, R>(values: T[], fn: (value: T) => Promise<R>, concurrency = 4): Promise<PromiseSettledResult<R>[]> {
  const results: PromiseSettledResult<R>[] = new Array(values.length);
  let cursor = 0;
  let stopped = false;
  await Promise.all(Array.from({ length: Math.min(concurrency, values.length) }, async () => {
    while (!stopped && cursor < values.length) {
      const index = cursor++;
      try { results[index] = { status: "fulfilled", value: await fn(values[index]) }; }
      catch (reason) {
        results[index] = { status: "rejected", reason };
        if (reason instanceof ProtectionError) stopped = true;
      }
    }
  }));
  for (const result of results) if (result?.status === "rejected") rethrowProtection(result.reason);
  return results;
}

