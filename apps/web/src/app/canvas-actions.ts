"use server";

import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { attemptAsVisitor } from "@/lib/demo-write";
import { share as coreShare, shareWithGroup as coreShareWithGroup } from "@ziffr/core/sharing";
import * as dash from "@ziffr/core/dashboards";
import { Refused } from "@ziffr/core/actor";
import { RevealNeedsConfirm, revealAsk, type RevealAsk } from "@ziffr/core/reveal-consent";
import type { ActionError } from "@/lib/action-error";
import { listOfferedForPicker } from "@ziffr/core/offered-picker";
import * as questions from "@ziffr/core/questions";
import { actionThreadLines } from "@ziffr/core/page-data";
import { formatValue } from "@ziffr/core/format";
import { getNumberStyle, getProfileMap } from "@/lib/data";
import { metricIdsWithBreakdown } from "@ziffr/core/breakdown-pickers";
import type { DropSource } from "@ziffr/core/dashboards";
import type { ConnectorId } from "@ziffr/core/connectors/index";
import type { ActionKind, ShareRole, TemplateId, WidgetSettings } from "@ziffr/core/types";

// Every lookup by an id from the browser is limited to the acting person's workspace, and every record created
// here lands in it (rows that belong to a dashboard or Metric take its workspace in the database).

const done = () => revalidatePath("/", "layout");

export type { DropSource } from "@ziffr/core/dashboards";

/** Drops something onto a dashboard: always an independent copy (GLOSSARY: Widget). */
export async function placeWidget(dashboardId: number, source: DropSource, pos?: { x: number; y: number }, confirmReveal?: boolean, expectedCount?: number): Promise<void | { reveal: RevealAsk } | ActionError> {
  return attemptAsVisitor("canvas-actions:placeWidget", async () => {
    const actor = await currentActor();
    try {
      await dash.placeWidget(actor, Number(dashboardId), source, pos, { confirmReveal: confirmReveal === true, ...(confirmReveal === true && Number.isSafeInteger(expectedCount) ? { expectedCount } : {}) });
    } catch (e) {
      // Someone would newly see the Metric: the core says so and the person confirms (#2949); the answer carries names only the editor may see.
      if (e instanceof RevealNeedsConfirm) return { reveal: await revealAsk(actor, e) };
      throw e;
    }
    done();
  });
}

/** Changes a dashboard's name and introduction; the core lets only its owner and Editors. */
export async function saveDashboardText(dashboardId: number, text: { name?: string; intro?: string }) {
  return attemptAsVisitor("canvas-actions:saveDashboardText", async () => {
    await dash.saveDashboardText(await currentActor(), Number(dashboardId), { name: text?.name, intro: text?.intro });
    done();
  });
}

/** Saves where the widgets of a dashboard sit and how large they are. */
export async function saveLayout(dashboardId: number, items: { i: string; x: number; y: number; w: number; h: number }[]) {
  return attemptAsVisitor("canvas-actions:saveLayout", async () => {
    await dash.saveLayout(await currentActor(), Number(dashboardId), items);
  });
}

/** Changes a widget's template, settings, title or Metrics. */
export async function updateWidget(id: number, patch: { template?: TemplateId; settings?: WidgetSettings; title?: string | null; metricIds?: number[] }) {
  return attemptAsVisitor("canvas-actions:updateWidget", async () => {
    try {
      await dash.updateWidget(await currentActor(), Number(id), patch ?? {});
    } catch (e) {
      // Changing a Metric here would show it to people who cannot see it: adding it as a new widget asks first (#2949).
      if (e instanceof RevealNeedsConfirm) throw new Refused(`${e.people.length} ${e.people.length === 1 ? "person" : "people"} would also see this Metric through this dashboard. Add it as a new widget instead: that asks you first.`);
      throw e;
    }
    done();
  });
}

/** Change view to a team template: the widget becomes the template, filled with these metrics. */
export async function applyTemplate(id: number, templateId: number, fills: number[][]) {
  return attemptAsVisitor("canvas-actions:applyTemplate", async () => {
    try {
      await dash.applyTemplate(await currentActor(), Number(id), Number(templateId), fills);
    } catch (e) {
      // This path cannot ask: people would newly see a Metric (#2949), so the person adds the widget instead, which asks.
      if (e instanceof RevealNeedsConfirm) throw new Refused(`${e.people.length} ${e.people.length === 1 ? "person" : "people"} would also see a Metric this template draws. Add it as a new widget instead: that asks you first.`);
      throw e;
    }
    done();
  });
}

/** Removes a widget. */
export async function removeWidget(id: number) {
  return attemptAsVisitor("canvas-actions:removeWidget", async () => {
    await dash.removeWidget(await currentActor(), Number(id));
    done();
  });
}

/** Save a copy of a widget (or an analysis result) into the viewer's Pool. */
export async function saveToPool(source: DropSource, title: string) {
  return attemptAsVisitor("canvas-actions:saveToPool", async () => {
    await dash.saveToPool(await currentActor(), source, String(title ?? ""));
    done();
  });
}

/** Deletes one of the viewer's saved widgets. */
export async function deleteSavedWidget(id: number) {
  return attemptAsVisitor("canvas-actions:deleteSavedWidget", async () => {
    await dash.deleteSavedWidget(await currentActor(), Number(id));
    done();
  });
}

/** Creates a dashboard. */
export async function createDashboardNamed(name: string) {
  return attemptAsVisitor("canvas-actions:createDashboardNamed", async () => {
    const id = await dash.createDashboard(await currentActor(), String(name ?? ""));
    done();
    return id;
  });
}

/** Shares something the viewer owns with a member, or takes the Share away; the core decides who may. */
export async function setShare(objectType: "metric" | "dashboard" | "deck", objectId: number, userId: string, role: ShareRole | null) {
  return attemptAsVisitor("canvas-actions:setShare", async () => {
    await coreShare(await currentActor(), objectType, Number(objectId), String(userId), role);
    done();
  });
}

/** Shares with a Group: everyone in it, now and later (GLOSSARY: Group). */
export async function setGroupShare(objectType: "metric" | "dashboard" | "deck", objectId: number, groupId: number, role: ShareRole | null) {
  return attemptAsVisitor("canvas-actions:setGroupShare", async () => {
    await coreShareWithGroup(await currentActor(), objectType, Number(objectId), Number(groupId), role);
    done();
  });
}

// Analysis Canvas: one scratch canvas per user.
/** Adds Metrics to the viewer's Analysis Canvas. */
export async function canvasAdd(metricIds: number[]) {
  return attempt(async () => {
    await dash.canvasAdd(await currentActor(), metricIds);
    done();
  });
}

/** Takes a Metric off the viewer's Analysis Canvas. */
export async function canvasRemove(metricId: number) {
  return attempt(async () => {
    await dash.canvasRemove(await currentActor(), Number(metricId));
    done();
  });
}

/** Sets the Metrics on the viewer's Analysis Canvas, and which of them is the one to explain where the caller names it. */
export async function canvasSet(metricIds: number[], explains?: number | null) {
  return attempt(async () => {
    await dash.canvasSet(await currentActor(), metricIds, typeof explains === "number" ? explains : null);
    done();
  });
}

/** Marks which Metric on the viewer's Analysis Canvas is the one to explain; the order of the canvas does not change. */
export async function canvasExplain(metricId: number) {
  return attempt(async () => {
    await dash.canvasExplain(await currentActor(), Number(metricId));
    done();
  });
}

/** The Offered Metrics the person may place, for a picker: names and ids of what the core serves to them as a member, or null.
 * The core decides who gets a list (not a Guest, not a key, only an owner or Editor of the Dashboard); nothing else is sent. */
export async function offeredPick(dashboardId?: number) {
  return listOfferedForPicker(await currentActor(), dashboardId === undefined ? {} : { dashboardId: Number(dashboardId) });
}

/** The ids of the Metrics this person sees that have a breakdown: what a chooser for a breakdown widget offers (the core answers only for what they see). */
export async function metricsWithBreakdown(): Promise<number[]> {
  return metricIdsWithBreakdown(await currentActor());
}

/** History popover: every Observation plus Actions for one metric. */
export async function getHistory(metricId: number) {
  return dash.metricHistory(await currentActor(), Number(metricId));
}

/** One Action's Thread, for a list that opens it in place; the core decides whether this person may read it (null if not).
 * Names and figures are written out here, so no profile goes to the browser. */
export async function readThread(actionId: number) {
  const actor = await currentActor();
  const t = await actionThreadLines(actor, Number(actionId));
  if (!t) return null;
  const [people, numberStyle] = await Promise.all([getProfileMap(), getNumberStyle()]);
  const name = (id: string) => people[id]?.name ?? "Someone who left";
  return {
    status: t.status, kind: t.kind, mayReply: t.mayReply, createdAt: t.createdAt, asker: name(t.askerId), assignee: name(t.assigneeId),
    messages: t.messages.map(({ authorId, correction: c, ...m }) => ({ ...m, author: name(authorId), correction: c && t.unit ? { value: formatValue(t.unit, c.value, numberStyle), status: c.status, apply: c.apply } : null })),
  };
}

/** Of the given people, those who can see the Metric and so may be asked about it; the core checks who asks. */
export async function peopleWhoSee(metricId: number, personIds: string[]) {
  return questions.whoCanBeAsked(await currentActor(), Number(metricId), Array.isArray(personIds) ? personIds.map(String) : []);
}

/** Ask a Question or assign a Task right where the viewer is. */
export async function assignInPlace(input: { metricId: number; period: string; assigneeId: string; kind: ActionKind; text: string; due?: string | null; breakdownLabel?: string | null; via?: ConnectorId | null; readGroupId?: number | null }) {
  return attemptAsVisitor("canvas-actions:assignInPlace", async () => {
    const id = await questions.ask(await currentActor(), input);
    done();
    return id;
  });
}

/** The assignee marks their task done, with the words in the reply box as its note, when there are any. */
export async function markTaskDone(actionId: number, _previous?: unknown, form?: FormData) {
  const note = form?.get("body");
  return attemptAsVisitor("canvas-actions:markTaskDone", async () => {
    await questions.markTaskDone(await currentActor(), Number(actionId), undefined, typeof note === "string" ? note : undefined);
    done();
  });
}
