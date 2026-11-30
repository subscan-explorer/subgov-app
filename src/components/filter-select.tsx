"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Select } from "@/components/ui";

/** Navigate to a server-rendered filter result while preserving its other filters. */
export function FilterSelect({ label, value, options }: {
  label: string;
  value: string;
  options: { value: string; label: string; href: string }[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <label className="flex items-center gap-2 text-xs text-mute">
      <span className="sr-only sm:not-sr-only">{label}</span>
      <Select
        aria-label={`Filter by ${label.toLowerCase()}`}
        aria-busy={pending || undefined}
        disabled={pending}
        className="!h-9 w-auto !rounded-full !text-[13px]"
        value={value}
        onChange={(event) => {
          const option = options.find((item) => item.value === event.target.value);
          if (option) startTransition(() => router.push(option.href, { scroll: false }));
        }}
      >
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </Select>
    </label>
  );
}
