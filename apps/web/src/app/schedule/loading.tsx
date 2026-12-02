import { PageBones } from "@/components/skeleton";

/** What shows at once while Schedule loads. */
export default function ScheduleLoading() {
  return <PageBones label="Loading Schedule" rows={6} />;
}
