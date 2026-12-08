import { listPage } from "@/lib/list-page";
import type { Metadata } from "next";
import Link from "next/link";
import { FilterSelect } from "@/components/filter-select";
import { AccountLink } from "@/components/account-link";
import { DataNotice } from "@/components/data-notice";
import { ListPagination } from "@/components/list-pagination";
import { PendingBackend } from "@/components/pending-backend";
import { PageHeader, Panel } from "@/components/ui";
import { withChain } from "@/lib/chain-query";
import { governanceChains } from "@/lib/chains";
import { formatBaseUnits, formatDate } from "@/lib/format";
import { activeNetwork } from "@/lib/network-server";
import { SUBSCAN_PAGE_SIZE } from "@/lib/pubfi";
import { liveTracks } from "@/lib/subscan-data";
import { addressOf, listOf, optionalGovernance } from "@/lib/subscan-optional";
import { formatOriginName } from "@/lib/referendum-tracks";

export const metadata: Metadata = { title: "Votes" };

type FeedVote = { account?: unknown; status?: string; amount?: string; votes?: string; conviction?: string | number; referendum_index?: number; origin?: string; block_timestamp?: number; voting_time?: number; extrinsic_index?: string };

const SIDES = [{ key: "all", label: "All" }, { key: "Ayes", label: "Aye" }, { key: "Nays", label: "Nay" }, { key: "Abstains", label: "Abstain" }] as const;

export default async function Page({ searchParams }: { searchParams: Promise<{ chain?: string; track?: string; side?: string; page?: string }> }) {
  const query = await searchParams;
  const network = await activeNetwork(query.chain);
  const chain = governanceChains[network];
  const page = listPage(query.page);
  const side = SIDES.find((item) => item.key === query.side)?.key ?? "all";
  const tracks = await liveTracks(network).catch(() => []);
  const track = tracks.find((item) => String(item.id) === query.track);
  // Account- and referendum-less scan/referenda/votes with `origin` is requested in subgov#98.
  const result = await optionalGovernance<{ list?: FeedVote[]; count?: number }>(network, "scan/referenda/votes", {
    page, row: SUBSCAN_PAGE_SIZE, valid: "valid", order: "desc",
    ...(track ? { origin: track.name } : {}),
    ...(side !== "all" ? { status: side } : {}),
  }, { pendingOnCodeError: true });
  const rows = result.available ? listOf<FeedVote>(result.data) : [];
  const count = result.available ? Number(result.data.count ?? rows.length) : 0;
  const href = (extra: Record<string, string | number | undefined>) => withChain("/votes/", network, { track: track?.id, side: side === "all" ? undefined : side, ...extra });
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Votes" description="The latest conviction votes across every OpenGov referendum. Times are UTC." />
      <div className="flex flex-wrap items-center gap-3">
        <FilterSelect label="Vote" value={side} options={SIDES.map((item) => ({
          value: item.key,
          label: item.key === "all" ? "All votes" : item.label,
          href: href({ side: item.key === "all" ? undefined : item.key, page: undefined }),
        }))} />
        <FilterSelect label="Track" value={track ? String(track.id) : ""} options={[
          { value: "", label: "All tracks", href: href({ track: undefined, page: undefined }) },
          ...tracks.map((item) => ({ value: String(item.id), label: item.displayName, href: href({ track: item.id, page: undefined }) })),
        ]} />
      </div>
      {!result.available ? <PendingBackend result={result} issue={98} what="The network-wide vote feed" /> : rows.length === 0 ? <DataNotice kind="empty">No votes match these filters.</DataNotice> : (
        <>
          <Panel padding="compact">
            <div className="table-scroll overflow-x-auto">
              <table className="subscan-table stack-table w-full min-w-[720px] text-left text-sm">
                <thead className="text-xs font-medium text-mute">
                  <tr>
                    <th scope="col">Voter</th>
                    <th scope="col">Referendum</th>
                    <th scope="col">Side</th>
                    <th scope="col">Amount</th>
                    <th scope="col">Conviction</th>
                    <th scope="col">Time</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => {
                    const who = addressOf(row.account);
                    const time = row.block_timestamp ?? row.voting_time;
                    const sideLabel = /aye/i.test(row.status ?? "") ? "Aye" : /nay/i.test(row.status ?? "") ? "Nay" : "Abstain";
                    return (
                      <tr key={`${row.extrinsic_index ?? index}-${row.referendum_index ?? "unknown"}-${who?.address ?? ""}-${sideLabel}`} className="group">
                        <td data-primary className="min-w-0">{who ? <AccountLink network={network} address={who.address} display={who.display} /> : "—"}</td>
                        <td data-label="Referendum">
                          <span>
                            {row.referendum_index != null ? <Link className="num text-link" href={withChain(`/referenda/${row.referendum_index}/`, network)}>#{row.referendum_index}</Link> : "—"}
                            {row.origin ? <span className="ml-2 text-xs text-mute">{formatOriginName(row.origin)}</span> : null}
                          </span>
                        </td>
                        <td data-label="Side" className={sideLabel === "Aye" ? "text-aye" : sideLabel === "Nay" ? "text-nay" : "text-abs"}>{sideLabel}</td>
                        <td data-label="Amount" className="num whitespace-nowrap">{formatBaseUnits(String(row.amount ?? row.votes ?? "0"), chain.decimals) ?? "—"} {chain.symbol}</td>
                        <td data-label="Conviction" className="num">{sideLabel !== "Abstain" && row.conviction != null ? `${Number(row.conviction) === 0 ? "0.1" : row.conviction}x` : "—"}</td>
                        <td data-label="Time" className="whitespace-nowrap text-mute">{time ? formatDate(new Date(time * 1000).toISOString()) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Panel>
          <ListPagination path="/votes/" network={network} page={page} totalPages={Math.max(1, Math.ceil(count / SUBSCAN_PAGE_SIZE))} extra={{ track: track?.id, side: side === "all" ? undefined : side }} />
        </>
      )}
    </div>
  );
}
