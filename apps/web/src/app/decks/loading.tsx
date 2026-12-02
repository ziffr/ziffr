import { PageBones } from "@/components/skeleton";

/** What shows at once while Decks loads. */
export default function DecksLoading() {
  return <PageBones label="Loading Decks" rows={5} />;
}
