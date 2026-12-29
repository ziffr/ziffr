// Sending a paste that names new numbers (spec 0145; GLOSSARY: Metric, Observation, Dashboard): creates the ticked
// ones for the person, puts them on their dashboard and records every value through Paste values. The names, periods
// and units come from the person's own cells, read again here; the browser only says which names to create.
import { assertCan, type Actor } from "./actor";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { LimitReached } from "./limit-reached";
import { createMetric, metricEffects, type MetricEffects } from "./metrics";
import { nameKey, newValuesOf, NEW_PERIODS } from "./paste-new";
import { newNumberCells, previewValues, recordPastedValues, type PasteInput, type PasteRefusal, type PasteReport } from "./paste-values";
import { submissionEffects, type SubmissionEffects } from "./submissions";
import { trialLimitMessage } from "./trials";
import type { Period } from "./types";

/** The name of the dashboard new numbers from a paste are put on. */
export const PASTE_DASHBOARD = "My numbers";

/** The most numbers one send creates. */
export const PASTE_CREATE_MAX = 100;

/** A number to create: its name as the paste wrote it, and how often it is collected. */
export type PasteCreate = { name: string; period: string };

/** What a send did: the paste's report, the numbers created, those that were not and why, and the dashboard to open. */
export type PasteSent = PasteReport & { created: string[]; notMade: { name: string; why: string }[]; dashboardId: number | null };

/** Checks the list a browser sent. */
function checkCreate(input: unknown): Map<string, Period> {
  if (input === undefined || input === null) return new Map();
  const bad = () => new Error("The paste could not be read. Paste it again.");
  if (!Array.isArray(input) || input.length > PASTE_CREATE_MAX) throw bad();
  return new Map(input.map((c: unknown) => {
    const { name, period } = (c ?? {}) as Record<string, unknown>;
    if (typeof name !== "string" || name.length > 200 || !(NEW_PERIODS as readonly unknown[]).includes(period)) throw bad();
    return [nameKey(name), period as Period] as const;
  }));
}

/** The person's dashboard for numbers from a paste, when they have one. */
async function ownPasteDashboard(actor: Actor): Promise<number | null> {
  const { data } = await db().from("dashboards").select("id").eq("workspace_id", actor.workspaceId).eq("owner_id", actor.personId).eq("name", PASTE_DASHBOARD).order("id").limit(1);
  return (data?.[0]?.id as number | undefined) ?? null;
}

/** Puts new numbers on the person's paste dashboard, made when missing. Null when it cannot be: the numbers and their
 * values stand without it. */
async function onDashboard(actor: Actor, metricIds: number[]): Promise<number | null> {
  try {
    const id = (await ownPasteDashboard(actor)) ?? (await createDashboard(actor, PASTE_DASHBOARD));
    for (const metricId of metricIds) await placeWidget(actor, id, { type: "metric", id: metricId }, undefined, { confirmReveal: true });
    return id;
  } catch (e) {
    console.error("The new numbers could not be put on a dashboard:", e instanceof Error ? e.message : e);
    return ownPasteDashboard(actor);
  }
}

/** Creates the ticked numbers and records the paste (spec 0145). A name is created only when the paste holds it, the
 * person sees no number of that name and at least one of its values can be sent; the person is its owner and its one
 * Submitter, and no Prompt goes out now since the values come with it. At the plan's limit the rest are left out and
 * named. A paste over the day's limit is refused before anything is created. */
export async function sendPaste(actor: Actor, input: PasteInput & { create?: PasteCreate[] }, effects: SubmissionEffects = submissionEffects, hooks: Parameters<typeof recordPastedValues>[3] = {}, metric: MetricEffects = metricEffects): Promise<PasteSent | PasteRefusal> {
  refuseInDemo(actor);
  const wanted = checkCreate(input?.create);
  const preview = await previewValues(actor, input);
  if (!preview.ok) return preview;
  const created: { id: number; name: string; places: string[] }[] = [];
  const notMade: PasteSent["notMade"] = [];
  if (wanted.size) {
    assertCan(actor, "create");
    const read = await newNumberCells(actor, input);
    if ("ok" in read) return read;
    const plans = preview.unknown.flatMap((u) => {
      const period = wanted.get(nameKey(u.name));
      if (!period) return [];
      const read_ = newValuesOf(read.cells.get(nameKey(u.name)) ?? [], period, read.ctx);
      return read_.values.length ? [{ name: u.name, period, ...read_ }] : [];
    });
    // Asked before anything is created: recording refuses such a paste whole, and would leave the numbers empty.
    const sending = plans.reduce((n, p) => n + p.values.length, preview.counts.recorded + preview.counts.history + preview.counts.replaces + preview.counts.adds_up + preview.counts.kept_beside + preview.counts.locked);
    if (sending > preview.leftToday) return { ok: false, reason: "daily_limit", detail: `You may send ${preview.leftToday.toLocaleString("en")} more values today, and this holds ${sending.toLocaleString("en")}. Nothing was recorded.` };
    let full: string | null = null;
    for (const p of plans) {
      if (full) { notMade.push({ name: p.name, why: full }); continue; }
      try {
        const m = await createMetric(actor, {
          name: p.name, period: p.period, format: p.format, unit: p.unit, unitPosition: p.unitPosition, aggregation: "last", submissionRule: "overwrite", submitters: [actor.personId],
        }, { ...metric, promptSubmitter: async () => false });
        // Its reminder emails carry the button "Add my numbers".
        const { error } = await db().from("metrics").update({ added_from_paste: true }).eq("id", m.id).eq("workspace_id", actor.workspaceId);
        if (error) console.error("added_from_paste could not be set:", error.message);
        created.push({ id: m.id, name: p.name, places: p.values.map((v) => v.place) });
      } catch (e) {
        const limit = e instanceof LimitReached || (e instanceof Error && e.message === trialLimitMessage("ZF430"));
        const why = e instanceof Error ? e.message : "It could not be created.";
        if (limit) full = why;
        notMade.push({ name: p.name, why });
      }
    }
  }
  // The preview showed the new numbers' cells as unknown: their outcomes are no longer expected.
  const isNew = new Set(created.flatMap((c) => c.places));
  const expected = Object.fromEntries(Object.entries(input.expected ?? {}).filter(([place]) => !isNew.has(place)));
  // The layout the preview read, so that names now known do not change how the cells are read.
  const report = await recordPastedValues(actor, { ...input, layout: preview.layout, expected }, effects, hooks);
  if (!report.ok) return report;
  const dashboardId = created.length ? await onDashboard(actor, created.map((c) => c.id)) : await ownPasteDashboard(actor);
  return { ...report, created: created.map((c) => c.name), notMade, dashboardId };
}
