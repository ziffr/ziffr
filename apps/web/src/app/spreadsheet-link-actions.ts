"use server";
// Spreadsheet Links (spec 0092; GLOSSARY: Spreadsheet Link): thin calls into the core (@ziffr/core/spreadsheet-links),
// which checks who may do what and what may be picked. The address is returned once, when it is made; the core keeps
// only its hash.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import * as links from "@ziffr/core/spreadsheet-links";
import { SITE_URL } from "@/lib/sign-in";

function refresh() {
  revalidatePath("/settings/profile");
  revalidatePath("/connectors/going-out", "layout");
}

/** Makes a Spreadsheet Link for the picked Metrics and answers its address this once. */
export async function makeSpreadsheetLink(name: string, metricIds: number[]) {
  return attempt(async () => {
    const { secret } = await links.makeSpreadsheetLink(await currentActor(), name, metricIds);
    refresh();
    // The Installation's own address, as in sign-in links: never one a request's Host header could choose.
    return `${SITE_URL}/api/spreadsheet/${secret}.csv`;
  });
}

/** Ends a Spreadsheet Link: the person's own, or, for Owners and Admins, anyone's in the Workspace. */
export async function revokeSpreadsheetLink(id: string) {
  return attempt(async () => {
    await links.revokeSpreadsheetLink(await currentActor(), id);
    refresh();
  });
}

/** An Owner switches Spreadsheet Links on or off for the Workspace. */
export async function setSpreadsheetLinks(on: boolean) {
  return attempt(async () => {
    await links.setSpreadsheetLinks(await currentActor(), on === true);
    refresh();
    revalidatePath("/metrics");
  });
}
