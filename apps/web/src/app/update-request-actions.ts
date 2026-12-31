"use server";
// Update Requests (GLOSSARY: Update Request; spec 0149): thin calls into the core, which decides who may send, see and
// cancel one and returns only Metrics and names that person may see.
import { cancelUpdateRequest, maySendUpdateRequest, previewUpdateRequest, sendUpdateRequest, updateProgress, type UpdateTarget } from "@ziffr/core/update-requests";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

const target = (t: { dashboardId?: unknown; slug?: unknown }): UpdateTarget => (t?.dashboardId !== undefined ? { dashboardId: Number(t.dashboardId) } : { slug: String(t?.slug ?? "") });

/** Whether to offer the button, and the open requests of this Dashboard or Metric. */
export async function updateRequestState(of: { dashboardId?: number; slug?: string }) {
  return attempt(async () => {
    const actor = await currentActor();
    const may = await maySendUpdateRequest(actor, target(of));
    return { may, open: may ? await updateProgress(actor, target(of)) : [] };
  });
}

/** What sending would do. */
export async function previewUpdate(of: { dashboardId?: number; slug?: string }, freshDays: number) {
  return attempt(async () => previewUpdateRequest(await currentActor(), target(of), Number(freshDays)));
}

/** Sends the request. */
export async function sendUpdate(of: { dashboardId?: number; slug?: string }, options: { freshDays: number; skip: number[]; note: string }) {
  return attempt(async () => sendUpdateRequest(await currentActor(), target(of), { freshDays: Number(options?.freshDays), skip: (Array.isArray(options?.skip) ? options.skip : []).map(Number), note: String(options?.note ?? "") }));
}

/** Cancels the person's own request. */
export async function cancelUpdate(id: number) {
  return attempt(async () => cancelUpdateRequest(await currentActor(), Number(id)));
}
