import { decodeAddress } from "@polkadot/util-crypto";
import { accountProfileIdentity } from "@/lib/account-profile";
import { rethrowProtection, settledMap } from "@/lib/abuse/core";

export type IdentityAccount = NonNullable<Parameters<typeof accountProfileIdentity>[0]> & { address?: string };

// The API formats SS58 addresses for its network; callers may use another prefix.
function accountKey(address: string): string {
  if (/^0x[0-9a-f]{40}$/i.test(address)) return address.toLowerCase();
  return Array.from(decodeAddress(address), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function batchAccountIdentities(
  addresses: string[],
  lookup: { accounts: (addresses: string[]) => Promise<IdentityAccount[]>; preview: (address: string) => Promise<string | null> },
): Promise<Record<string, string>> {
  const unique = [...new Set(addresses)].slice(0, 12);
  if (!unique.length) return {};
  const keys = new Map(unique.map((address) => [address, accountKey(address)]));
  const rows = new Map<string, IdentityAccount>();
  try {
    for (const row of await lookup.accounts(unique)) {
      if (!row.address) continue;
      try { rows.set(accountKey(row.address), row); } catch { /* Ignore malformed upstream addresses. */ }
    }
  } catch (error) {
    rethrowProtection(error);
    // A failed batch may still be recoverable through bounded lightweight lookups.
  }
  const results = await settledMap(unique, async (address) => {
    const row = rows.get(keys.get(address)!);
    // A returned account without an identity is a valid result, not a cache miss.
    const name = row ? accountProfileIdentity(row) : await lookup.preview(address);
    return name ? [address, name] as const : null;
  });
  return Object.fromEntries(results.flatMap((result) => result?.status === "fulfilled" && result.value ? [result.value] : []));
}
