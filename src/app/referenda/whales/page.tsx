import type { Metadata } from "next";
import Link from "next/link";
import { ThumbsUp, ThumbsDown, Minus, CircleHelp } from "lucide-react";
import { AccountLink } from "@/components/account-link";
import { DataNotice } from "@/components/data-notice";
import { PendingBackend } from "@/components/pending-backend";
import { ChoiceGroup, PageHeader, Panel } from "@/components/ui";
import { withChain } from "@/lib/chain-query";
import { governanceChains } from "@/lib/chains";
import { formatBaseUnits } from "@/lib/format";
import { activeNetwork } from "@/lib/network-server";
import { addressOf, listOf, optionalGovernance } from "@/lib/subscan-optional";

export const metadata: Metadata = { title: "Whale votes" };

type Whale = { account?: unknown; votes?: string; capital?: string; referenda_count?: number; latest?: { referendum_index: number; status?: string; votes?: string }[] };

export default async function Page({ searchParams }: { searchParams: Promise<{ chain?: string; status?: string }> }) {
  const query = await searchParams;
  const network = await activeNetwork(query.chain);
  const chain = governanceChains[network];
  const status = query.status === "history" ? "history" : "active";
  // Endpoint requested in subgov#96.
  const result = await optionalGovernance<{ list?: Whale[]; decimals?: number; symbol?: string }>(network, "scan/referenda/whales", { status, page: 0, row: 50 });
  const decimals = result.available ? result.data.decimals ?? chain.decimals : chain.decimals;
  const symbol = result.available ? result.data.symbol ?? chain.symbol : chain.symbol;
  const amount = (value?: string) => (value ? `${formatBaseUnits(value, decimals) ?? value} ${symbol}` : "—");
  const rows = result.available ? listOf<Whale>(result.data) : [];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Whale votes"
        description={status === "active" ? "Accounts with the most voting power on referenda that are still open." : "Accounts with the most voting power across past referenda."} />
      <ChoiceGroup aria-label="Whale scope">
        {(["active", "history"] as const).map((value) => (
          <Link key={value} href={withChain("/referenda/whales/", network, { status: value === "active" ? undefined : value })} aria-current={value === status ? "page" : undefined}
            className={value === status ? "rounded-full bg-paper px-4 py-2 text-sm text-ink" : "rounded-full bg-panel px-4 py-2 text-sm text-mute hover:text-paper"}>
            {value === "active" ? "Open referenda" : "History"}
          </Link>
        ))}
      </ChoiceGroup>
      {!result.available ? <PendingBackend result={result} issue={96} what="Whale voting data" /> : rows.length === 0 ? <DataNotice kind="empty">No whale votes on record.</DataNotice> : (
        <Panel padding="compact">
          <div className="table-scroll overflow-x-auto">
            <table className="subscan-table stack-table w-full min-w-[760px] text-left text-sm">
              <thead className="text-xs font-medium text-mute">
                <tr>
                  <th scope="col" className="w-10">#</th>
                  <th scope="col">Account</th>
                  <th scope="col">Voting power</th>
                  <th scope="col">Capital</th>
                  <th scope="col">Referenda</th>
                  <th scope="col">Recent votes</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => {
                  const who = addressOf(row.account);
                  return (
                    <tr key={who?.address ?? index} className="group">
                      <td data-label="Rank" className="num text-mute">{index + 1}</td>
                      <td data-primary className="min-w-0">{who ? <AccountLink network={network} address={who.address} display={who.display} /> : "—"}</td>
                      <td data-label="Voting power" className="num whitespace-nowrap">{amount(row.votes)}</td>
                      <td data-label="Capital" className="num whitespace-nowrap text-mute">{amount(row.capital)}</td>
                      <td data-label="Referenda" className="num">{row.referenda_count != null ? row.referenda_count.toLocaleString() : "—"}</td>
                      <td data-label="Recent votes">
                        <div className="inline-flex flex-wrap justify-end gap-x-3 gap-y-1 text-xs sm:justify-start">
                          {(row.latest ?? []).slice(0, 5).map((vote) => {
                            const side = /^ayes?$/i.test(vote.status ?? "") ? "Aye" : /^nays?$/i.test(vote.status ?? "") ? "Nay" : /^abstains?$/i.test(vote.status ?? "") ? "Abstain" : vote.status;
                            const Icon = side === "Aye" ? ThumbsUp : side === "Nay" ? ThumbsDown : side === "Abstain" ? Minus : CircleHelp;
                            const voteLabel = side || "Unknown vote";
                            return <Link key={vote.referendum_index} className="inline-flex items-center gap-1.5 text-link" href={withChain(`/referenda/${vote.referendum_index}/`, network)} title={`${voteLabel} on #${vote.referendum_index}`} aria-label={`${voteLabel} on referendum ${vote.referendum_index}`}>
                              <Icon size={14} aria-hidden="true" className={side === "Aye" ? "text-success-text" : side === "Nay" ? "text-error-text" : "text-mute"} />
                              <span className="num">#{vote.referendum_index}</span>
                            </Link>;
                          })}
                          {(row.latest ?? []).length === 0 ? <span className="text-mute">—</span> : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
