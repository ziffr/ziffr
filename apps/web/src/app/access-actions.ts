"use server";
// "Who can see this" and asking for access (GLOSSARY: Share). Thin calls into the core (@ziffr/core/sharing), which
// checks who acts and in which Workspace.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { asVisitor } from "@/lib/demo-write";
import * as sharing from "@ziffr/core/sharing";
import * as ways from "@ziffr/core/access-ways";
import * as pending from "@ziffr/core/invitation-shares";
import * as takeOff from "@ziffr/core/take-off";
import { attempt } from "@/lib/action-result";
import type { ObjectType } from "@ziffr/core/access";
import { releaseRecipientsOfMetric } from "@ziffr/ee-release-lists";

/** Who can see it and why; the owner also gets open requests. For a Metric also the outside Recipients of Release Lists (the core decides who may ask). */
export async function whoCanSee(type: ObjectType, id: number) {
  const actor = await currentActor();
  const data = await sharing.whoCanSee(actor, type, Number(id));
  return { ...data, recipients: type === "metric" ? await releaseRecipientsOfMetric(actor, Number(id)) : null };
}

/** The ways people have access to a Metric, dashboard or deck, for the Share panel: what the person asking may know (the core decides). `only` names the people to look at. */
export async function accessWays(type: ObjectType, id: number, only?: string[]) {
  const ids = Array.isArray(only) ? only.slice(0, 500).map(String) : undefined;
  return ways.accessWays(await currentActor(), type, Number(id), ids);
}

/** The Shares waiting for an invitation to be accepted, for the Share panel: only for a person who may share the thing (the core decides). */
export async function pendingShares(type: ObjectType, id: number) {
  return pending.pendingShares(await currentActor(), type, Number(id));
}

/** Asks the owner for access; the owner hears about it. */
export async function requestAccess(type: ObjectType, id: number) {
  return asVisitor("access-actions:requestAccess", async () => {
    const r = await sharing.requestAccess(await currentActor(), type, Number(id));
    revalidatePath("/", "layout");
    return r;
  });
}

/** The owner grants Viewer access, or declines; the requester is told either way. */
export async function decideAccess(requestId: number, grant: boolean) {
  await asVisitor("access-actions:decideAccess", async () => {
    await sharing.decideAccess(await currentActor(), Number(requestId), Boolean(grant));
    revalidatePath("/", "layout");
  });
}

/** How many dashboards and decks the Metric's owner cannot see still show it (counts only); zero for anyone else, so the control stays away. */
export async function hiddenPlacementCount(metricId: number) {
  return takeOff.countHiddenPlacements(await currentActor(), Number(metricId)).catch(() => ({ dashboards: 0, decks: 0 }));
}

/** The Metric's owner takes it off the dashboards and decks they cannot see (the core decides who may and answers counts only). */
export async function takeMetricOffHidden(metricId: number) {
  return attempt(async () => {
    const r = await takeOff.takeMetricOffHidden(await currentActor(), Number(metricId));
    revalidatePath("/", "layout");
    return r;
  });
}
