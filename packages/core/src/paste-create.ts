// Sending a paste that names new numbers (spec 0146; GLOSSARY: Metric, Observation, Dashboard): creates the ticked
// ones for the person, puts them on their dashboard and records every value through Paste values. The names, periods
// and units come from the person's own cells, read again here; the browser only says which names to create.
import { assertCan, type Actor } from "./actor";
import { createDashboard, placeWidget } from "./dashboards";
import { db } from "./db";
import { refuseInDemo } from "./demo";
import { LimitReached } from "./workspace-limits";
import { createMetric, metricEffects, type MetricEffects } from "./metrics";
import { nameKey, newValuesOf, NEW_PERIODS } from "./paste-new";
import { newNumberCells, previewValues, recordPastedValues, type PasteInput, type PasteRefusal, type PasteReport } from "./paste-values";
import { submissionEffects, type SubmissionEffects } from "./submissions";
import { trialLimitMessage } from "./trials";
import type { Period } from "./types";
import { admitSubmitted } from "./value-admission";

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

/** The person's own dashboards for numbers from a paste, oldest first. */
async function ownPasteDashboards(actor: Actor): Promise<number[]> {
  const { data } = await db().from("dashboards").select("id").eq("workspace_id", actor.workspaceId).eq("owner_id", actor.personId).eq("name", PASTE_DASHBOARD).order("id").limit(50);
  return (data ?? []).map((d) => d.id as number);
}

/** Whether only its owner can see a dashboard: no Share (to a person or a Group, an empty one too), no Share an Invitation
 * still carries and no View Link that still stands. A failed read counts as seen by others. */
async function onlyOwnerSees(ws: string, dashboardId: number): Promise<boolean> {
  const [shares, invited, links] = await Promise.all([
    db().from("shares").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("object_type", "dashboard").eq("object_id", dashboardId),
    db().from("invitation_shares").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("object_type", "dashboard").eq("object_id", dashboardId).is("applied_at", null),
    db().from("view_links").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("object_type", "dashboard").eq("object_id", dashboardId).is("revoked_at", null),
  ]);
  return [shares, invited, links].every((r) => !r.error && r.count === 0);
}

/** Puts new numbers on a paste dashboard of the person that nobody else can see, made when there is none, so sending a
 * paste never shows a number to anyone (no `confirmReveal`). Null when it cannot be: the numbers and their values stand
 * without it. */
async function onDashboard(actor: Actor, metricIds: number[]): Promise<number | null> {
  let used: number | null = null;
  try {
    let id: number | null = null;
    for (const own of await ownPasteDashboards(actor)) if (await onlyOwnerSees(actor.workspaceId, own)) { id = own; break; }
    id ??= await createDashboard(actor, PASTE_DASHBOARD);
    for (const metricId of metricIds) {
      await placeWidget(actor, id, { type: "metric", id: metricId });
      used = id;
    }
  } catch (e) {
    console.error("The new numbers could not be put on a dashboard:", e instanceof Error ? e.message : e);
  }
  return used;
}

/** Creates the ticked numbers and records the paste (spec 0146). A name is created only when the paste holds it, the
 * person sees no number of that name and at least one of its values can be sent; the person is its owner and its one
 * Submitter, and no Prompt goes out now since the values come with it. At the plan's limit the rest are left out and
 * named. A paste over the person's or the Workspace's limit for the day is refused before anything is
 * created. */
export async function sendPaste(actor: Actor, input: PasteInput & { create?: PasteCreate[] }, effects: SubmissionEffects = submissionEffects, hooks: Parameters<typeof recordPastedValues>[3] = {}, metric: MetricEffects = metricEffects): Promise<PasteSent | PasteRefusal> {
  const wanted = checkCreate(input?.create);
  // Nothing to create: a plain paste, then the way to the person's dashboard.
  if (!wanted.size) {
    const report = await recordPastedValues(actor, input, effects, hooks);
    return report.ok ? { ...report, created: [], notMade: [], dashboardId: (await ownPasteDashboards(actor))[0] ?? null } : report;
  }
  refuseInDemo(actor);
  const preview = await previewValues(actor, input);
  if (!preview.ok) return preview;
  const created: { id: number; name: string; places: string[] }[] = [];
  const notMade: PasteSent["notMade"] = [];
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
  // The Workspace's limit too, asked without taking any of it.
  if (plans.length) {
    const room = await admitSubmitted({ workspaceId: actor.workspaceId, personId: null, link: null, bulk: true }, sending, true);
    if (!room.ok) return { ok: false, reason: "daily_limit", detail: room.detail };
  }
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
  // The preview showed the new numbers' cells as unknown: their outcomes are no longer expected.
  const isNew = new Set(created.flatMap((c) => c.places));
  const expected = Object.fromEntries(Object.entries(input.expected ?? {}).filter(([place]) => !isNew.has(place)));
  // The layout the preview read, so that names now known do not change how the cells are read.
  const report = await recordPastedValues(actor, { ...input, layout: preview.layout, expected }, effects, hooks);
  const dashboardId = created.length ? await onDashboard(actor, created.map((c) => c.id)) : null;
  // Refused after all (someone else used the room meanwhile): the person is told which numbers now wait for values.
  if (!report.ok) return created.length ? { ...report, detail: `${report.detail} These numbers were created and hold no values yet: ${created.map((c) => c.name).join(", ")}. Send again to fill them.` } : report;
  return { ...report, created: created.map((c) => c.name), notMade, dashboardId };
}
