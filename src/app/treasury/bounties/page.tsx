import { listPage } from "@/lib/list-page";
import type { Metadata } from "next";
import { DataNotice } from "@/components/data-notice";
import { ButtonLink, PageHeader, Panel } from "@/components/ui";
import { BountyRow } from "@/components/treasury-rows";
import { ListPagination } from "@/components/list-pagination";
import { withChain } from "@/lib/chain-query";
import { activeNetwork } from "@/lib/network-server";
import { SUBSCAN_PAGE_SIZE } from "@/lib/pubfi";
import { isBountyStatusFilter, treasuryLive } from "@/lib/subscan-treasury";

export const metadata: Metadata = { title: "Bounties" };

// Active first: the full history is dominated by thousands of rejected spam proposals.
const FILTERS = [
  { key: "active", label: "Active" },
  { key: "historical", label: "Historical" },
  { key: "all", label: "All" },
] as const;
const DEFAULT_FILTER = "active";

export default async function Page({ searchParams }: { searchParams: Promise<{ chain?: string; page?: string; status?: string }> }) {
  const params = await searchParams;
  const network = await activeNetwork(params.chain);
  const page = listPage(params.page);
  const row = SUBSCAN_PAGE_SIZE;
  const current = params.status === "all" ? "all" : isBountyStatusFilter(params.status) ? params.status : DEFAULT_FILTER;
  const status = current === "all" ? undefined : current;
  const urlStatus = (key: string) => key === DEFAULT_FILTER ? undefined : key;
  const extra = { status: urlStatus(current) };

  let data;
  try {
    data = await treasuryLive.bountiesPage(network, { page, row, ...(status ? { status } : {}) });
  } catch {
    data = null;
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.count / row)) : 1;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader kicker="Treasury" title="Bounties" />
      <div role="group" aria-label="Filter by status" className="filter-row">
        {FILTERS.map((f) => (
          <ButtonLink
            key={f.key}
            size="sm"
            variant={current === f.key ? "brass" : "ghost"}
            aria-current={current === f.key ? "page" : undefined}
            href={withChain("/treasury/bounties/", network, { status: urlStatus(f.key) })}
            scroll={false}
          >
            {f.label}
          </ButtonLink>
        ))}
      </div>
      {data === null ? (
        <DataNotice kind="error">Unable to load bounties right now.</DataNotice>
      ) : data.rows.length === 0 ? (
        current !== "all"
          ? <DataNotice kind="empty">No {current} bounties on this network.</DataNotice>
          : <DataNotice kind="empty" title="No bounties">No bounties found for this network.</DataNotice>
      ) : (
        <>
          <Panel className="divide-y divide-line">
            {data.rows.map((b, i) => <BountyRow key={b.proposal_id ?? b.id ?? b.bounty_id ?? i} row={b} index={i} network={network} />)}
          </Panel>
          <ListPagination path="/treasury/bounties/" network={network} page={page} totalPages={totalPages} extra={extra} />
        </>
      )}
    </div>
  );
}
