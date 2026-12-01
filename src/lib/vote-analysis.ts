import { convictionMultiplier } from "./conviction-voting";

export const ANALYSIS_SIDES = ["Aye", "Nay", "Abstain"] as const;
export type AnalysisRow = { account: { address: string }; delegate_account?: { address?: string } | null; status: string; amount: string; votes: string; conviction: string | number; voting_time?: number };
export type AnalysisPage = { code?: number; data?: { count?: number; list?: AnalysisRow[] | null } };
export type AnalysisBucket = { label: string; values: [number, number, number] };
export type VoteAnalysis = {
  direct: number; delegated: number; participation: [number, number, number];
  capital: AnalysisBucket[]; power: AnalysisBucket[];
  convictionAccounts: AnalysisBucket[]; convictionPower: AnalysisBucket[];
  dates: AnalysisBucket[]; missingDates: number; splitAccounts: number;
};

/** Never return a partial set as a referendum-wide statistic. The limit bounds upstream work. */
export async function collectAnalysisRows(read: (page: number) => Promise<AnalysisPage>, pageSize = 20, limit = 5000): Promise<AnalysisRow[]> {
  const first = await read(0);
  const count = first.data?.count;
  if (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0 || count > limit) throw new Error("Complete vote statistics are unavailable for this referendum.");
  const rows: AnalysisRow[] = [];
  const seen = new Set<string>();
  const append = (response: AnalysisPage, page: number) => {
    const list = response.data?.list ?? [];
    if (response.code !== 0 || response.data?.count !== count || !Array.isArray(list) || list.length !== Math.min(pageSize, count - page * pageSize)) throw new Error("The vote index changed or returned an incomplete page. Retry the analysis.");
    for (const row of list) {
      const key = `${row.account?.address}|${row.status}`;
      if (!row.account?.address || seen.has(key)) throw new Error("The vote index returned overlapping pages. Retry the analysis.");
      seen.add(key); rows.push(row);
    }
  };
  append(first, 0);
  const deadline = Date.now() + 45_000;
  for (let page = 1; page < Math.ceil(count / pageSize); page += 4) {
    if (Date.now() > deadline) throw new Error("Loading the full vote index took too long. Retry the analysis.");
    const pages = Array.from({ length: Math.min(4, Math.ceil(count / pageSize) - page) }, (_, i) => page + i);
    const batch = await Promise.all(pages.map(read));
    batch.forEach((response, i) => append(response, pages[i]));
  }
  return rows;
}

const zero = (): [number, number, number] => [0, 0, 0];
const bucket = (label: string): AnalysisBucket => ({ label, values: zero() });
const ranges = () => ["<1", "1–10", "10–100", "100–1k", "1k–10k", "10k–100k", "100k–1M", "≥1M"].map(bucket);
const uint = (value: string) => {
  if (typeof value !== "string" || !/^\d+$/.test(value)) throw new Error("Vote amounts are unavailable or invalid.");
  return BigInt(value);
};

/** Aggregate exact base units before converting chart values. Delegations never enter direct-voter charts. */
export function aggregateVoteAnalysis(rows: AnalysisRow[], decimals: number): VoteAnalysis {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 30) throw new Error("Invalid token precision.");
  const unit = BigInt(10) ** BigInt(decimals);
  const edges = [1, 10, 100, 1000, 10000, 100000, 1000000].map(n => BigInt(n) * unit);
  const binIndex = (n: bigint) => { const i = edges.findIndex(edge => n < edge); return i < 0 ? edges.length : i; };
  const capital = ranges(), power = ranges();
  const convictions = ["0.1×", "1×", "2×", "3×", "4×", "5×", "6×", "Split"];
  const convictionAccounts = convictions.map(bucket), convictionPower = convictions.map(bucket);
  const weighted = convictions.map(() => [BigInt(0), BigInt(0), BigInt(0)]);
  const direct = new Set<string>(), delegated = new Set<string>();
  const sides = ANALYSIS_SIDES.map(() => new Set<string>());
  const byAccount = new Map<string, { side: number; amount: bigint; power: bigint; conviction: number | null; time: number | null }[]>();
  for (const row of rows) {
    const side = ({ Ayes: 0, Nays: 1, Abstains: 2 } as Record<string, number>)[row.status];
    if (side == null || !row.account?.address) throw new Error("Unrecognized vote in the index.");
    const address = row.account.address;
    if (row.delegate_account?.address) { delegated.add(address); continue; }
    direct.add(address); sides[side].add(address);
    const time = typeof row.voting_time === "number" && Number.isFinite(row.voting_time) && row.voting_time > 0 && row.voting_time < 8640000000000 ? row.voting_time * 1000 : null;
    const legs = byAccount.get(address) ?? [];
    if (legs.some(leg => leg.side === side)) throw new Error("Duplicate current votes in the index.");
    legs.push({ side, amount: uint(row.amount), power: side === 2 ? BigInt(0) : uint(row.votes), conviction: convictionMultiplier(row.conviction), time });
    byAccount.set(address, legs);
  }
  let missingDates = 0, splitAccounts = 0;
  const dated: { day: number; sides: number[] }[] = [];
  for (const legs of byAccount.values()) {
    const split = legs.length > 1 || legs.some(leg => leg.side === 2);
    if (split) splitAccounts++;
    for (const leg of legs) {
      // Each account appears at most once per side and bucket; split positions may overlap.
      capital[binIndex(leg.amount)].values[leg.side]++;
      if (leg.side === 2) continue;
      power[binIndex(leg.power)].values[leg.side]++;
      const c = split ? 7 : leg.conviction === 0.1 ? 0 : leg.conviction;
      if (c == null || !Number.isInteger(c) || c < 0 || c > (split ? 7 : 6)) throw new Error("Unknown conviction in the vote index.");
      convictionAccounts[c].values[leg.side]++;
      weighted[c][leg.side] += leg.power;
    }
    const times = legs.map(leg => leg.time);
    if (times.some(t => t == null)) { missingDates++; continue; }
    dated.push({ day: Math.floor(Math.max(...times as number[]) / 86_400_000), sides: legs.map(leg => leg.side) });
  }
  weighted.forEach((v, i) => v.forEach((n, side) => { convictionPower[i].values[side] = Number(n) / Number(unit); }));
  const dates: AnalysisBucket[] = [];
  if (dated.length) {
    const days = dated.map(v => v.day), first = Math.min(...days), last = Math.max(...days);
    const width = Math.max(1, Math.ceil((last - first + 1) / 10));
    const label = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10);
    for (let day = first; day <= last; day += width) dates.push(bucket(width === 1 ? label(day) : `${label(day)} – ${label(day + width - 1)}`));
    for (const row of dated) for (const side of row.sides) dates[Math.floor((row.day - first) / width)].values[side]++;
  }
  return { direct: direct.size, delegated: delegated.size, participation: sides.map(s => s.size) as [number, number, number], capital, power, convictionAccounts, convictionPower, dates, missingDates, splitAccounts };
}
