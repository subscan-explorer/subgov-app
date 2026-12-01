import { ListPageSkeleton } from "@/components/loading-skeleton";

export default function Loading() {
  return <ListPageSkeleton title="Fellowship" description="Explore Technical Fellowship members and their governance activity." stats={4} rows={4} />;
}
