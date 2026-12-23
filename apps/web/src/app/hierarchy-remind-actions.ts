"use server";
// Remind from a Hierarchy's list of missing values (spec 0131; GLOSSARY: Hierarchy Item, Due Date): a thin call into
// ee/hierarchies, which decides who may remind and who is reminded. The browser names only the cell and the period.
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";
import { remindMissing } from "@ziffr/ee-hierarchies";

/** Reminds those who still owe one cell's value. */
export async function remindCell(input: { itemId: string; numberId: string; period: string }) {
  return attempt(async () => remindMissing(await currentActor(), { itemId: String(input?.itemId), numberId: String(input?.numberId), period: String(input?.period) }));
}
