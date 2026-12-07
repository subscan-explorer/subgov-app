import { ListPageSkeleton } from "@/components/loading-skeleton";

export default function Loading() {
  return <ListPageSkeleton title="" back kicker stats={2} rows={4} />;
}
