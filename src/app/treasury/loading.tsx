import { ListPageSkeleton } from "@/components/loading-skeleton";

export default function Loading() {
  return <ListPageSkeleton title="Treasury" description="Follow treasury spending, payouts, and funded bounties." stats={3} rows={5} />;
}
