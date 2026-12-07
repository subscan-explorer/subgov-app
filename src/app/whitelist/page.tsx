import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { WhitelistList } from "@/components/whitelist-list";

export const metadata: Metadata = { title: "Whitelisted calls" };

export default function Page() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Whitelisted calls"
        description="Proposal calls approved by the Technical Fellowship for use in the Whitelisted Caller track. Each entry is removed after execution." />
      <WhitelistList />
    </div>
  );
}
