"use client";

import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { useChain, useChainHref } from "@/hooks/use-chain-href";
import { bubbleBounds, packBubbles } from "@/lib/bubble-pack";
import { voteVotingPower } from "@/lib/conviction-voting";
import { formatBaseUnits, shortAddr } from "@/lib/format";
import type { NestedVote } from "@/lib/gov-actions";
import type { Vote } from "@/lib/types";

const sideColor = { Aye: "var(--color-aye)", Nay: "var(--color-nay)", Abstain: "var(--color-abs)" } as const;
const voterKey = (item: { address: string; side: Vote["side"] }) => `${item.address}:${item.side}`;

/** Area shows weight; visible labels and a persistent detail panel identify each voter without hover. */
export function VoteBubbles({ votes, nested }: { votes: Vote[]; nested: NestedVote[] | null }) {
  const chain = useChain();
  const chainHref = useChainHref();
  const selectId = useId();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const items = useMemo(() => {
    const rows = nested?.length
      ? nested.map(row => ({ address: row.address, display: row.display, side: row.side, votes: row.votes, delegations: row.delegations.length }))
      : votes.map(vote => ({ address: vote.voter, display: vote.identity, side: vote.side, votes: (voteVotingPower(vote) ?? BigInt(0)).toString(), delegations: 0 }));
    return rows.map(item => ({ item, weight: Number(item.votes) / 10 ** chain.decimals })).filter(row => Number.isFinite(row.weight));
  }, [nested, votes, chain.decimals]);
  const bubbles = useMemo(() => packBubbles(items, 60, 3), [items]);
  const [minX, minY, width, height] = bubbleBounds(bubbles);
  const selected = bubbles.find(bubble => voterKey(bubble.item) === selectedKey)?.item ?? bubbles[0]?.item;
  const amount = (item: NonNullable<typeof selected>) => `${formatBaseUnits(item.votes, chain.decimals) ?? item.votes} ${chain.symbol} ${item.side === "Abstain" ? "support" : "votes"}`;
  const describe = (item: NonNullable<typeof selected>) => `${item.display?.trim() ? `${item.display.trim()} · ` : ""}${item.address} · ${item.side} · ${amount(item)}${item.delegations ? ` · ${item.delegations} delegations` : ""}`;
  if (!selected) return <p className="text-sm text-mute">No votes to chart yet.</p>;
  return <div>
    <p className="mb-4 text-xs text-mute">Select a bubble or choose a voter to see their address and voting weight.</p>
    <div className="vote-bubble-chart" style={{ maxWidth: `${384 * width / height}px`, aspectRatio: `${width} / ${height}` }} role="group" aria-label="Aye/Nay voting power and Abstain support by voter">
      {bubbles.map(bubble => {
        const key = voterKey(bubble.item);
        const display = bubble.item.display?.trim();
        return <button key={key} type="button" className="vote-bubble" aria-label={describe(bubble.item)} aria-pressed={voterKey(selected) === key}
          title={describe(bubble.item)} onClick={() => setSelectedKey(key)}
          style={{ left: `${(bubble.x - bubble.r - minX) / width * 100}%`, top: `${(bubble.y - bubble.r - minY) / height * 100}%`, width: `${bubble.r * 2 / width * 100}%`, height: `${bubble.r * 2 / height * 100}%`, background: `color-mix(in srgb, ${sideColor[bubble.item.side]} 75%, var(--color-panel))`, color: bubble.item.side === "Abstain" ? "var(--color-paper)" : "#1b1b20" }}>
          <span className="vote-bubble-label" aria-hidden="true">
            {display ? <span className="vote-bubble-identity">{display}</span> : null}
            <span className="vote-bubble-address"><span className="vote-bubble-short">{shortAddr(bubble.item.address, 2)}</span><span className="vote-bubble-long">{shortAddr(bubble.item.address, 4)}</span></span>
          </span>
        </button>;
      })}
    </div>
    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-mute">
      {(["Aye", "Nay", "Abstain"] as const).map(side => <span key={side}><i className="mr-1.5 inline-block size-2 rounded-full" style={{ background: sideColor[side] }} />{side}</span>)}
      <span>{nested?.length ? "Size: Aye/Nay votes incl. delegations; Abstain support · shown voter groups" : "Size: Aye/Nay voting power; Abstain support · shown votes"}</span>
    </div>
    <div className="mt-5 border-t border-line pt-4">
      <div className="flex flex-wrap items-center gap-3"><label htmlFor={selectId} className="text-xs text-mute">Voter</label>
        <select id={selectId} className="subscan-input min-w-0 max-w-full flex-1" value={voterKey(selected)} onChange={event => setSelectedKey(event.target.value)}>
          {bubbles.map(({ item }) => <option key={voterKey(item)} value={voterKey(item)}>{item.display?.trim() || shortAddr(item.address, 6)} · {item.side}</option>)}
        </select>
      </div>
      <div className="mt-3 min-w-0 text-sm" aria-live="polite" aria-atomic="true">
        {selected.display?.trim() ? <p className="mb-1 break-words font-medium">{selected.display.trim()}</p> : null}
        <Link className="text-link break-all" href={chainHref(`/user/${encodeURIComponent(selected.address)}/`)}>{selected.address}</Link>
        <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-mute"><span>{selected.side}</span><span className="num">{amount(selected)}</span>{selected.delegations > 0 ? <span>{selected.delegations} delegations included</span> : null}</p>
      </div>
    </div>
  </div>;
}
