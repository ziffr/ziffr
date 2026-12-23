"use server";
// Scheduled Exports (GLOSSARY: Scheduled Export; spec 0132, ticket #3520): thin calls into the core, which checks who may
// (Owners and Admins, never the demo or an Access Key), every id and every field. A storage login passes through once, on its
// way to be stored sealed; nothing here returns it.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { estimateExport } from "@ziffr/core/export-choices";
import * as destinations from "@ziffr/core/export-destinations";
import { runScheduledExportNow } from "@ziffr/core/export-runs";
import * as exports from "@ziffr/core/scheduled-exports";

const PATH = "/connectors/going-out/exports";
const changed = () => revalidatePath(PATH, "layout");

/** Makes a Scheduled Export and answers its id. */
export async function createScheduledExport(input: exports.ScheduledExportInput) {
  return attempt(async () => {
    const made = await exports.createScheduledExport(await currentActor(), input);
    changed();
    return made.id;
  });
}

/** Changes a Scheduled Export. */
export async function updateScheduledExport(id: string, patch: Partial<exports.ScheduledExportInput>) {
  return attempt(async () => {
    await exports.updateScheduledExport(await currentActor(), String(id), patch);
    changed();
  });
}

/** Deletes a Scheduled Export. */
export async function deleteScheduledExport(id: string) {
  return attempt(async () => {
    await exports.deleteScheduledExport(await currentActor(), String(id));
    changed();
  });
}

/** About how large one run of a choice would be. */
export async function estimateScheduledExport(input: { metricIds: number[]; tagIds: string[]; format: string }) {
  return attempt(async () => estimateExport(await currentActor(), input));
}

/** Runs a Scheduled Export now; answers what the run says, in words, when it failed. */
export async function runExportNow(id: string) {
  return attempt(async () => {
    const run = await runScheduledExportNow(await currentActor(), String(id));
    changed();
    return run.status === "failed" ? run.reason : null;
  });
}

/** Saves where a Scheduled Export's files are sent, the login with it. */
export async function setExportDestination(id: string, input: Parameters<typeof destinations.setExportDestination>[2]) {
  return attempt(async () => {
    await destinations.setExportDestination(await currentActor(), String(id), input);
    changed();
  });
}

/** Writes a small test file to the storage; answers what went wrong, or the SFTP server's fingerprint to confirm. */
export async function testExportDestination(id: string) {
  return attempt(async () => {
    const result = await destinations.testExportDestination(await currentActor(), String(id));
    changed();
    return result;
  });
}

/** Pins the SFTP server's host key. */
export async function confirmExportHostKey(id: string, fingerprint: string) {
  return attempt(async () => {
    await destinations.confirmExportHostKey(await currentActor(), String(id), String(fingerprint));
    changed();
  });
}

/** Removes the storage and its login. */
export async function removeExportDestination(id: string) {
  return attempt(async () => {
    await destinations.removeExportDestination(await currentActor(), String(id));
    changed();
  });
}
