"use server";
// The server actions of the Spreadsheet Source screens (spec 0147; GLOSSARY: Spreadsheet Source). Each is a thin call into
// the core, which checks the person, the Workspace and the shape of everything sent from the browser.
import { revalidatePath } from "next/cache";
import {
  createSpreadsheetSource, deleteSpreadsheetSource, recordSpreadsheetValues, removeSpreadsheetPlace, renameSpreadsheetSource,
  saveSpreadsheetName, saveSpreadsheetPlace, spreadsheetReadingContext,
} from "@ziffr/core/spreadsheet-sources";
import type { NamePairing, Place, SpreadsheetValue } from "@ziffr/core/spreadsheet-source";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

/** Saves Places and name pairings, starting a Source first where the file has none yet. */
export async function savePlacesAction(sourceId: number | null, places: Place[], names: NamePairing[]) {
  return attempt(async () => {
    const actor = await currentActor();
    // The name is never taken from the file: a file name can say what is in the file.
    const id = sourceId ?? (await createSpreadsheetSource(actor, "My spreadsheet")).id;
    for (const place of places.slice(0, 200)) await saveSpreadsheetPlace(actor, id, place);
    for (const name of names.slice(0, 500)) await saveSpreadsheetName(actor, id, name);
    revalidatePath("/sources/spreadsheet", "layout");
    return { id };
  });
}

/** Records the checked values, as if the person had typed them. */
export async function sendValuesAction(sourceId: number, values: SpreadsheetValue[], confirmed: { metricId: number; period: string }[]) {
  return attempt(async () => {
    const result = await recordSpreadsheetValues(await currentActor(), sourceId, { values, confirmed });
    revalidatePath("/", "layout");
    return result;
  });
}

/** What the reading of one of the person's Sources needs, as it stands now. */
export async function readingContextAction(sourceId: number) {
  return attempt(async () => spreadsheetReadingContext(await currentActor(), sourceId));
}

/** Gives a Source another name. */
export async function renameSourceAction(sourceId: number, name: string) {
  return attempt(async () => {
    await renameSpreadsheetSource(await currentActor(), sourceId, name);
    revalidatePath("/sources/spreadsheet", "layout");
    return { ok: true as const };
  });
}

/** Deletes a Source. The recorded values stay. */
export async function deleteSourceAction(sourceId: number) {
  return attempt(async () => {
    await deleteSpreadsheetSource(await currentActor(), sourceId);
    revalidatePath("/sources/spreadsheet", "layout");
    return { ok: true as const };
  });
}

/** Forgets one Place of a Source. */
export async function removePlaceAction(sourceId: number, metricId: number) {
  return attempt(async () => {
    await removeSpreadsheetPlace(await currentActor(), sourceId, metricId);
    revalidatePath("/sources/spreadsheet", "layout");
    return { ok: true as const };
  });
}
