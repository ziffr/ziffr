import { PageBones } from "@/components/skeleton";

/** What shows at once while Home, or any page without a loading state of its own, loads (Next.js loading state). */
export default function RootLoading() {
  return <PageBones label="Loading" rows={4} cards={3} />;
}
