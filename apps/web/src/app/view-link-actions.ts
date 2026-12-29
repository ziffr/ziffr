"use server";
// View Links (GLOSSARY: View Link): made, listed and revoked by the owner of the dashboard or deck, through the core;
// Owners and Admins may also revoke any of the Workspace from Connections → Going out.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import * as links from "@ziffr/core/view-links";
import { RevealNeedsConfirm, revealAsk, type RevealAsk } from "@ziffr/core/reveal-consent";
import type { ActionError } from "@/lib/action-error";
import * as workspaceLinks from "@ziffr/core/workspace-view-links";
import { listSnapshots } from "@ziffr/core/snapshots";
import { fixTagLists, tagWidgetCount } from "@ziffr/core/tag-lists";
import { visibleDashboards } from "@ziffr/core/access";

/** The View Links of a dashboard or deck, for its owner. */
export async function listViewLinks(type: "dashboard" | "deck", id: number) {
  return links.listViewLinks(await currentActor(), type, Number(id));
}

/** Makes a View Link; returns its token. */
export async function createViewLink(type: "dashboard" | "deck", id: number, input: { label: string; expires: string; frozen: boolean; snapshotId?: number | null; showNames?: boolean; showNotes?: boolean }) {
  return attempt(async () => {
    const token = await links.createViewLink(await currentActor(), type, Number(id), { label: String(input?.label ?? ""), expires: String(input?.expires ?? ""), frozen: Boolean(input?.frozen), snapshotId: input?.snapshotId === null || input?.snapshotId === undefined ? null : Number(input.snapshotId), showNames: input?.showNames === true, showNotes: input?.showNotes === true });
    revalidatePath("/", "layout");
    return token;
  });
}

/** What a new link would show with no number because it rests on a Total, by name (spec 0058). */
export async function emptyInLink(type: "dashboard" | "deck", id: number, snapshotId: number | null) {
  return links.emptyInLink(await currentActor(), type === "deck" ? "deck" : "dashboard", Number(id), snapshotId === null ? null : Number(snapshotId));
}

/** How many Offered Metrics a dashboard or deck holds, for the notice before a link is made (spec 0100): a count only. */
export async function offeredInLink(type: "dashboard" | "deck", id: number) {
  return links.offeredInLink(await currentActor(), type === "deck" ? "deck" : "dashboard", Number(id));
}

/** The Metrics a link to this Snapshot leaves out because they were deleted since (spec 0065). */
export async function deletedInLink(dashboardId: number, snapshotId: number) {
  return links.deletedInLink(await currentActor(), Number(dashboardId), Number(snapshotId));
}

/** A dashboard's Snapshots a View Link may show: those already shown (spec 0013). */
export async function shownSnapshots(dashboardId: number) {
  return (await listSnapshots(await currentActor(), Number(dashboardId))).filter((s) => s.shownAt).map((s) => ({ id: s.id, label: s.label }));
}

/** How many widgets of the owner's dashboard show all Metrics with a Tag: a View Link needs their lists fixed first (spec 0038). */
export async function tagListsToFix(dashboardId: number): Promise<number> {
  const actor = await currentActor();
  const id = Number(dashboardId);
  // Only the dashboard's owner makes View Links; anyone else is told nothing.
  if (!(await visibleDashboards(actor.workspaceId, actor.personId)).some((d) => d.id === id && d.role === "owner")) return 0;
  return tagWidgetCount(actor.workspaceId, id);
}

/** "Fix the list": replaces each Tag widget by the Metrics the owner sees now (spec 0038). */
export async function fixListsForLink(dashboardId: number, confirmReveal?: boolean, expectedCount?: number): Promise<number | { reveal: RevealAsk } | ActionError> {
  return attempt(async () => {
    const actor = await currentActor();
    try {
      const n = await fixTagLists(actor, Number(dashboardId), { confirmReveal: confirmReveal === true, ...(confirmReveal === true && Number.isSafeInteger(expectedCount) ? { expectedCount } : {}) });
      revalidatePath("/", "layout");
      return n;
    } catch (e) {
      // The fixed list shows these Metrics to everyone the dashboard is shown to: the person is asked first (#2949).
      if (e instanceof RevealNeedsConfirm) return { reveal: await revealAsk(actor, e) };
      throw e;
    }
  });
}

/** Switches whether a View Link shows people's names (ticket #590). */
export async function setViewLinkNames(linkId: number, showNames: boolean) {
  return attempt(async () => {
    await links.setViewLinkNames(await currentActor(), Number(linkId), showNames === true);
    revalidatePath("/", "layout");
  });
}

/** Switches whether a View Link shows Value Notes (spec 0064). */
export async function setViewLinkNotes(linkId: number, showNotes: boolean) {
  return attempt(async () => {
    await links.setViewLinkNotes(await currentActor(), Number(linkId), showNotes === true);
    revalidatePath("/", "layout");
  });
}

/** Revokes a View Link. */
export async function revokeViewLink(linkId: number) {
  return attempt(async () => {
    await links.revokeViewLink(await currentActor(), Number(linkId));
    revalidatePath("/", "layout");
  });
}

/** Revokes any View Link of the Workspace, for Owners and Admins; the core says who may. */
export async function revokeWorkspaceViewLink(linkId: number) {
  return attempt(async () => {
    await workspaceLinks.revokeWorkspaceViewLink(await currentActor(), Number(linkId));
    revalidatePath("/", "layout");
  });
}
