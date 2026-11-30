"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { withChain } from "@/lib/chain-query";
import { excerptTitle, pctOrDash } from "@/lib/format";
import type { ChainId, Referendum } from "@/lib/types";
import { TextButton } from "@/components/ui";

export function ReferendumCarousel({ referenda, network }: { referenda: Referendum[]; network: ChainId }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(true);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (referenda.length < 2 || paused || hovered || focused || reducedMotion) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setIndex((value) => (value + 1) % referenda.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [referenda.length, paused, hovered, focused, reducedMotion]);
  if (!referenda.length) return null;
  const current = index % referenda.length;
  const r = referenda[current];
  return (
    <div className="ov-carousel" role="region" aria-label="Active referenda" aria-roledescription="carousel"
      onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)} onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
      {referenda.length > 1 ? <div className="ov-carousel-controls">
        <TextButton type="button" aria-label="Previous referendum" onClick={() => setIndex((current + referenda.length - 1) % referenda.length)}>←</TextButton>
        <span className="ov-label num">{current + 1} / {referenda.length}</span>
        <TextButton type="button" aria-label="Next referendum" onClick={() => setIndex((current + 1) % referenda.length)}>→</TextButton>
        {!reducedMotion ? <TextButton type="button" onClick={() => setPaused(!paused)}>{paused ? "Resume" : "Pause"}</TextButton> : null}
      </div> : null}
      <Link href={withChain(`/referenda/${r.id}/`, network)} className="ov-spot" aria-label={`Referendum ${r.id}: ${r.title}`}>
        <div className="ov-spot-top"><span className="mono">#{r.id} · {r.trackLabel ?? `Track ${r.trackId}`}</span><span>{r.status}</span></div>
        <div className="ov-spot-title">{excerptTitle(r.title)}</div>
        <div className="ov-bar"><span style={{ width: `${Math.min(100, Math.max(0, r.approval ?? 0))}%` }} /></div>
        <div className="ov-spot-foot"><span>Approval <b className="num">{pctOrDash(r.approval)}</b></span><span>View proposal →</span></div>
      </Link>
    </div>
  );
}
