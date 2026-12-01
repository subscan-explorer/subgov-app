import "server-only";
import { decodeAddress } from "@polkadot/util-crypto";
import { isValidChain } from "@/lib/chain-query";
import { ProtectionError, text } from "./core";
import { actionBudget, metric } from "./server";
import type { ActionResult } from "./result";

export function validateChain(value: unknown) {
  if (typeof value !== "string" || !isValidChain(value)) throw new ProtectionError("invalid", 0);
}
export function validateAddress(value: unknown) {
  text(value, 66);
  try { if (decodeAddress(value).length !== 32) throw new Error(); }
  catch { throw new ProtectionError("invalid", 0); }
}
export async function guarded<T>(prepare: () => Promise<{ cost: number; read: () => Promise<T> }>): Promise<ActionResult<T>> {
  try {
    const { cost, read } = await prepare();
    await actionBudget(cost);
    return { ok: true, data: await read() };
  } catch (error) {
    if (error instanceof ProtectionError) {
      metric("action_" + error.code);
      return { ok: false, error: { code: error.code, message: error.message, retryAfter: error.retryAfter } };
    }
    metric("action_error");
    return { ok: false, error: { code: "unavailable", message: "Queries are temporarily unavailable. Please try again shortly.", retryAfter: 30 } };
  }
}
