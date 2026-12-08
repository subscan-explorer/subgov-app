"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button, Input, Select } from "@/components/ui";
import { useChainHref } from "@/hooks/use-chain-href";
import { cn } from "@/lib/utils";

type Filter = { key: string; label: string };

/** Status and track filters with URL-backed navigation and loading feedback. */
export function ReferendaBrowser({
  path = "/referenda/",
  filters,
  status,
  tracks,
  track,
  children,
}: {
  path?: string;
  filters: Filter[];
  status: string;
  tracks: { id: number; label: string }[];
  track: number | null;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const chainHref = useChainHref();
  const [pending, startTransition] = useTransition();
  const [jump, setJump] = useState("");
  const [jumpError, setJumpError] = useState<string | null>(null);
  const go = (next: { status?: string; track?: number | null }) => {
    const nextStatus = next.status ?? status;
    const nextTrack = next.track === undefined ? track : next.track;
    startTransition(() => {
      router.push(chainHref(path, {
        status: nextStatus === "all" ? undefined : nextStatus,
        track: nextTrack ?? undefined,
      }), { scroll: false });
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
        {filters.length ? (
          <label className="flex w-full items-center gap-2 text-xs text-mute sm:w-auto">
            <span className="sr-only sm:not-sr-only">Status</span>
            <Select
              aria-label="Filter by status"
              className="!h-11 min-w-0 flex-1 !rounded-full sm:!h-9 sm:w-auto sm:flex-none sm:!text-[13px]"
              value={status}
              onChange={(event) => go({ status: event.target.value })}
            >
              {filters.map((filter) => <option key={filter.key} value={filter.key}>{filter.key === "all" ? "All statuses" : filter.label}</option>)}
            </Select>
          </label>
        ) : null}
        {tracks.length ? (
          <label className="flex w-full items-center gap-2 text-xs text-mute sm:w-auto">
            <span className="sr-only sm:not-sr-only">Track</span>
            <Select
              aria-label="Filter by track"
              className="!h-11 min-w-0 flex-1 !rounded-full sm:!h-9 sm:w-auto sm:flex-none sm:!text-[13px]"
              value={track ?? ""}
              onChange={(event) => go({ track: event.target.value ? Number(event.target.value) : null })}
            >
              <option value="">All tracks</option>
              {tracks.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </Select>
          </label>
        ) : null}
        <form
          className="flex w-full items-center gap-2 sm:w-auto"
          onSubmit={(event) => {
            event.preventDefault();
            const value = jump.trim().replace(/^#/, "");
            if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
              setJumpError("Enter a referendum number, e.g. 1944");
              return;
            }
            setJumpError(null);
            startTransition(() => router.push(chainHref(`${path}${Number(value)}/`)));
          }}
        >
          <label htmlFor="referendum-jump" className="sr-only">Go to referendum number</label>
          <Input
            id="referendum-jump"
            inputMode="numeric"
            autoComplete="off"
            placeholder="Go to #"
            value={jump}
            aria-invalid={jumpError ? true : undefined}
            aria-describedby={jumpError ? "referendum-jump-error" : undefined}
            className="!h-11 min-w-0 flex-1 !rounded-full sm:!h-9 sm:!w-28 sm:flex-none sm:!text-[13px]"
            onChange={(event) => { setJump(event.target.value); setJumpError(null); }}
          />
          <Button type="submit" size="sm" variant="line">Open</Button>
        </form>
      </div>
      {jumpError ? <p id="referendum-jump-error" className="-mt-2 text-xs text-nay" role="alert">{jumpError}</p> : null}
      <div aria-busy={pending || undefined} className={cn("transition-opacity duration-200", pending && "opacity-50")}>
        {children}
      </div>
    </div>
  );
}
