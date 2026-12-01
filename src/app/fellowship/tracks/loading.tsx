import { ListPageSkeleton } from "@/components/loading-skeleton";

export default function Loading() {
  return <ListPageSkeleton title="Fellowship tracks" description="Compare deposit requirements, voting periods, and decision limits for Fellowship tracks." back rows={3} />;
}
