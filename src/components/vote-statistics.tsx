"use client";

import { useState } from "react";
import { useChain } from "@/hooks/use-chain-href";
import { ANALYSIS_SIDES, type AnalysisBucket, type VoteAnalysis } from "@/lib/vote-analysis";

const colors = ["var(--color-aye)", "var(--color-nay)", "var(--color-abs)"];
const compact = (n: number) => new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
const precise = (n: number) => new Intl.NumberFormat("en", { maximumFractionDigits: 4 }).format(n);

function Measure({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: [string, string][] }) {
  return <div className="flex flex-wrap gap-1 rounded-full bg-panel-2 p-1" role="group" aria-label={label}>
    {options.map(([key, text]) => <button type="button" key={key} aria-pressed={value === key} onClick={() => onChange(key)} className={`rounded-full px-3 py-1.5 text-xs ${value === key ? "bg-paper text-ink" : "text-mute hover:text-paper"}`}>{text}</button>)}
  </div>;
}

/** CSS marks keep text at its native size on narrow layouts; an exact table is keyboard/touch accessible. */
function Chart({ rows, unit, title, sides = 3, dates = false }: { rows: AnalysisBucket[]; unit: string; title: string; sides?: number; dates?: boolean }) {
  const peak = Math.max(1, ...rows.flatMap(row => row.values.slice(0, sides)));
  const step = 10 ** Math.floor(Math.log10(peak));
  const ceiling = Math.ceil(peak / step) * step;
  if (!rows.length) return <p className="mt-4 text-sm text-mute">No dated votes available.</p>;
  return <div className="mt-4">
    <div className="vote-chart" role="img" aria-label={`${title}. ${unit}; exact values are available below.`}>
      <div className="vote-chart-axis"><span>{compact(ceiling)}</span><span>{compact(ceiling / 2)}</span><span>0</span></div>
      <div className="min-w-0">
        <div className="vote-chart-plot">
          {rows.map(row => <div key={row.label} className="vote-chart-bin">{row.values.slice(0, sides).map((value, side) => <div key={side} className="vote-chart-bar" style={{ height: `${value / ceiling * 100}%`, background: colors[side] }} title={`${row.label} · ${ANALYSIS_SIDES[side]} · ${precise(value)} ${unit}`} />)}</div>)}
        </div>
        <div className={`vote-chart-labels ${dates ? "vote-chart-dates" : ""}`}>
          {rows.map(row => <span key={row.label}><i>{dates ? row.label.split(" – ").map(d => d.slice(5)).join("–") : row.label}</i></span>)}
        </div>
      </div>
    </div>
    <details className="mt-3 text-xs text-mute">
      <summary className="cursor-pointer py-1">View values<span className="sr-only"> for {title}</span></summary>
      <div className="overflow-x-auto"><table className="mt-2 w-full text-right num"><caption className="sr-only">{title} · {unit}</caption><thead><tr><th scope="col" className="p-2 text-left font-normal">Range</th>{ANALYSIS_SIDES.slice(0, sides).map(side => <th scope="col" key={side} className="p-2 font-normal">{side}</th>)}</tr></thead><tbody>{rows.map(row => <tr key={row.label} className="border-t border-line"><th scope="row" className="p-2 text-left font-normal">{row.label}</th>{row.values.slice(0, sides).map((n, i) => <td className="p-2 text-paper" key={i}>{precise(n)}</td>)}</tr>)}</tbody></table></div>
    </details>
  </div>;
}

export function VoteStatisticsView({ data }: { data: VoteAnalysis }) {
  const chain = useChain();
  const [measure, setMeasure] = useState("capital");
  const [conviction, setConviction] = useState("accounts");
  return <div>
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4 text-xs text-mute">
      <span>Direct voters · full indexed referendum</span>
      <span className="flex gap-4">{ANALYSIS_SIDES.map((side, i) => <span key={side}><i className="mr-1.5 inline-block size-2 rounded-full" style={{ background: colors[i] }} />{side}</span>)}</span>
    </div>
    <div className="grid items-center gap-5 sm:grid-cols-2">
      <div><h3 className="text-sm font-medium">Participation</h3><p className="mt-1"><strong className="num text-3xl font-medium">{data.direct.toLocaleString()}</strong> <span className="text-xs text-mute">direct voters</span></p><p className="mt-1 text-xs text-mute">{data.delegated.toLocaleString()} delegated voters · excluded from charts</p></div>
      <div>{ANALYSIS_SIDES.map((side, i) => <div key={side} className="my-2 grid grid-cols-[3.5rem_1fr_3rem] items-center gap-3 text-xs"><span>{side}</span><div className="h-2 overflow-hidden rounded-full bg-panel-2"><div className="h-full rounded-full" style={{ width: `${data.direct ? data.participation[i] / data.direct * 100 : 0}%`, background: colors[i] }} /></div><span className="num text-right">{data.participation[i].toLocaleString()}</span></div>)}</div>
    </div>
    {data.direct === 0 ? <p className="mt-6 text-sm text-mute">No direct votes to chart yet.</p> : <>
      <section className="mt-6 border-t border-line pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-medium">Vote size distribution</h3><p className="mt-1 text-xs text-mute">Accounts by {measure === "capital" ? "capital" : "conviction-weighted power"} · {chain.symbol}{measure === "power" ? " votes" : ""}</p></div><Measure label="Distribution measure" value={measure} onChange={setMeasure} options={[["capital", "Capital"], ["power", "Voting power"]]} /></div>
        <Chart title="Vote size distribution" rows={measure === "capital" ? data.capital : data.power} unit="accounts" sides={measure === "capital" ? 3 : 2} />
        <p className="mt-3 text-xs text-mute">Log-spaced ranges; first and last are open-ended. {measure === "capital" ? "Includes Abstain capital." : "Excludes Abstain support."}</p>
      </section>
      <div className="mt-6 grid gap-6 border-t border-line pt-5 min-[1400px]:grid-cols-2">
        <section><h3 className="text-sm font-medium">Conviction used</h3><div className="mt-2 flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-mute">{conviction === "accounts" ? "Accounts" : `${chain.symbol} votes`}</span><Measure label="Conviction measure" value={conviction} onChange={setConviction} options={[["accounts", "Accounts"], ["power", "Power"]]} /></div><Chart title="Conviction used" rows={conviction === "accounts" ? data.convictionAccounts : data.convictionPower} unit={conviction === "accounts" ? "accounts" : `${chain.symbol} votes`} sides={2} /><p className="mt-3 text-xs text-mute">Aye / Nay only. Identified split ballots are grouped separately.</p></section>
        <section><h3 className="text-sm font-medium">Latest vote by date</h3><p className="mt-3 text-xs text-mute">Accounts · UTC · equal-duration date buckets</p><Chart title="Latest vote by date" rows={data.dates} unit="accounts" dates /><p className="mt-3 text-xs text-mute">Current valid votes grouped by latest vote date, not historical turnout.{data.missingDates > 0 ? ` ${data.missingDates.toLocaleString()} accounts have no complete timestamp and are excluded.` : ""}</p></section>
      </div>
      <p className="mt-6 border-t border-line pt-4 text-xs text-mute">Each account is counted once per position. Split voters can appear in multiple positions. Indexed data may lag the on-chain tally.</p>
    </>}
  </div>;
}
