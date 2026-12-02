import { FormBones } from "@/components/skeleton";

/** What shows at once while a value due from the Schedule is looked up, before it hands over to the form (Next.js loading state). */
export default function OpenValueDueLoading() {
  return <FormBones label="Loading" />;
}
