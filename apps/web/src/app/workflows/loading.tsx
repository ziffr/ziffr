import { PageBones } from "@/components/skeleton";

/** What shows at once while Workflows loads. */
export default function WorkflowsLoading() {
  return <PageBones label="Loading Workflows" rows={5} />;
}
