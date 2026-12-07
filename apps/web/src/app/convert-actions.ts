"use server";
// Turning one into another (spec 0010, ticket #149; spec 0069): a deck from a dashboard. The core checks the person
// may open the source, may create, and sees every Metric copied.
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attemptAsVisitor } from "@/lib/demo-write";
import { makeDeckFromDashboard } from "@ziffr/core/deck-write";

/** Makes a new deck from a dashboard's Metrics and opens it; the core checks the person opens the dashboard, may
 * create and sees every Metric it shows. */
export async function makeDeck(sourceId: number) {
  return attemptAsVisitor("convert-actions:makeDeck", async () => {
    const made = await makeDeckFromDashboard(await currentActor(), Number(sourceId));
    revalidatePath("/", "layout");
    redirect(`/decks/${made}/slides`);
  });
}
