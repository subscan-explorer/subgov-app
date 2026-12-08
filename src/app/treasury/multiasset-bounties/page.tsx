import type { Metadata } from "next";
import { MultiAssetBountyList } from "@/components/treasury-onchain";
import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Multi-asset bounties" };

export default function Page() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Multi-asset bounties"
        description="Explore bounties funded in USDT, USDC, or other assets." />
      <MultiAssetBountyList />
    </div>
  );
}
