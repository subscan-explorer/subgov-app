"use client";

import { DataNotice } from "@/components/data-notice";
import { ModuleHeader, Panel } from "@/components/ui";
import { useChain, useChainHref } from "@/hooks/use-chain-href";
import { formatBaseUnits, shortAddr } from "@/lib/format";
import { nestedVotes, type NestedVote } from "@/lib/gov-actions";
import { referendumVoteAnalysis } from "@/lib/vote-analysis-actions";
import { VoteBubbles } from "@/components/vote-bubbles";
import { VoteStatisticsView } from "@/components/vote-statistics";
import type { VoteAnalysis } from "@/lib/vote-analysis";
import type { Vote } from "@/lib/types";
import Link from "next/link";
import { useEffect, useState } from "react";

function NestedList({ rows }: { rows: NestedVote[] }) {
  const chain = useChain();
  const chainHref = useChainHref();
  const amount = (value: string) => `${formatBaseUnits(value, chain.decimals) ?? value} ${chain.symbol}`;
  return (
    <ul className="divide-y divide-line">
      {rows.map((row) => (
        <li key={`${row.address}-${row.side}`} className="py-3 text-sm">
          <details>
            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3">
              <span className="min-w-0"><Link className="text-link" href={chainHref(`/user/${encodeURIComponent(row.address)}/`)}>{row.display ?? shortAddr(row.address, 6)}</Link> <span className={row.side === "Aye" ? "text-success-text" : row.side === "Nay" ? "text-error-text" : "text-mute"}>{row.side}</span></span>
              <span className="num text-xs text-mute">{amount(row.votes)}{row.delegations.length ? ` · ${row.delegations.length} delegations` : ""}</span>
            </summary>
            {row.delegations.length ? (
              <ul className="ml-4 mt-2 border-l border-line pl-3 text-xs">
                {row.delegations.map((item) => (
                  <li key={item.address} className="flex flex-wrap justify-between gap-2 py-1">
                    <Link className="text-link" href={chainHref(`/user/${encodeURIComponent(item.address)}/`)}>{item.display ?? shortAddr(item.address, 6)}</Link>
                    <span className="num text-mute">{amount(item.votes)}{item.conviction ? ` · ${item.conviction}` : ""}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="ml-4 mt-1 text-xs text-mute">No delegations.</p>}
          </details>
        </li>
      ))}
    </ul>
  );
}

/** Bubble / nested / statistics views next to the flat vote table. */
export function VoteInsights(props: { referendumId: number; votes: Vote[] }) {
  const chain = useChain();
  return <VoteInsightsForReferendum key={`${chain.id}:${props.referendumId}`} {...props} />;
}

function VoteInsightsForReferendum({ referendumId, votes }: { referendumId: number; votes: Vote[] }) {
  const chain = useChain();
  const [view, setView] = useState<"bubble" | "nested" | "statistics">("statistics");
  const [nested, setNested] = useState<{ available: boolean; rows: NestedVote[] } | null>(null);
  const [stats, setStats] = useState<{ data: VoteAnalysis | null; error?: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    nestedVotes(chain.id, referendumId).then((value) => { if (!cancelled) setNested(value); }).catch(() => { if (!cancelled) setNested({ available: false, rows: [] }); });
    referendumVoteAnalysis(chain.id, referendumId).then((value) => { if (!cancelled) setStats(value); }).catch(() => { if (!cancelled) setStats({ data: null, error: "Complete vote statistics could not be loaded." }); });
    return () => { cancelled = true; };
  }, [chain.id, referendumId, attempt]);
  return (
    <Panel padding="content">
      <ModuleHeader title="Vote analysis" meta={
        <span className="flex flex-wrap gap-1" role="group" aria-label="Vote view">
          {(["statistics", "bubble", "nested"] as const).map((value) => (
            <button key={value} type="button" aria-pressed={view === value} onClick={() => setView(value)}
              className={view === value ? "rounded-full bg-paper px-3 py-1 text-xs text-ink" : "rounded-full bg-panel-2 px-3 py-1 text-xs text-mute hover:text-paper"}>
              {value === "bubble" ? "Bubble" : value === "nested" ? "Nested" : "Statistics"}
            </button>
          ))}
        </span>
      } />
      {view === "bubble" ? <VoteBubbles votes={votes} nested={nested?.available ? nested.rows : null} />
        : view === "nested" ? (!nested ? <p className="text-sm text-mute" role="status">Loading…</p> : nested.available ? <NestedList rows={nested.rows} /> : <DataNotice kind="info" title="Waiting on the data service">Nested votes with their delegations need the vote index requested in subgov #94.</DataNotice>)
        : (!stats ? <p className="text-sm text-mute" role="status">Loading…</p> : stats.data ? <VoteStatisticsView data={stats.data} /> : <DataNotice kind="info" title="Statistics unavailable">{stats.error}<button type="button" className="mt-3 block text-link" onClick={() => { setStats(null); setAttempt(value => value + 1); }}>Retry statistics</button></DataNotice>)}
    </Panel>
  );
}
