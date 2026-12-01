import { ListPageSkeleton } from "@/components/loading-skeleton";

export default function Loading() {
  return <ListPageSkeleton title="Delegation" description="Explore delegates and their voting activity. Choose who votes on your behalf for each OpenGov track." rows={6} />;
}
