import { PageBones } from "@/components/skeleton";

/** What shows at once while Analyze loads. */
export default function AnalyzeLoading() {
  return <PageBones label="Loading Analyze" rows={3} cards={2} />;
}
