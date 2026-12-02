import { FormBones } from "@/components/skeleton";

/** What shows at once while a combined form loads (Next.js loading state). */
export default function CombinedSubmitLoading() {
  return <FormBones label="Loading" fields={3} />;
}
