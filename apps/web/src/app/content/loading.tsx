import { PageBones } from "@/components/skeleton";

/** What shows at once while Content loads. */
export default function ContentLoading() {
  return <PageBones label="Loading Content" rows={6} />;
}
