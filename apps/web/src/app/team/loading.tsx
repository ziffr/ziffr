import { PageBones } from "@/components/skeleton";

/** What shows at once while Members and Groups loads. */
export default function TeamLoading() {
  return <PageBones label="Loading Members and Groups" rows={6} />;
}
