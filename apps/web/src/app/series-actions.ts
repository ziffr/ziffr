"use server";
// A Metric's Target Series, Projections, description and Sources (GLOSSARY: Target Series, Projection, Metric, Editor),
// changed by its owner or its Editors through the core. Owners, Admins and the owner archive it and bring it back
// (GLOSSARY: Archived Metric). Deleting is in metric-delete-actions.ts.
import { assertRangeOnForPeople } from "@ziffr/core/allowed-range-view";
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { inDemoVisit } from "@/lib/demo-visit-action";
import { attemptAsVisitor } from "@/lib/demo-write";
import { demoTextForVisit } from "@ziffr/core/demo-text";
import { askMeNow as coreAskMeNow, type AskNowResult } from "@ziffr/core/ask-now";
import { recordOwnValue } from "@ziffr/core/record-own-value";
import { recordCheckIn as coreRecordCheckIn } from "@ziffr/ee-goals";
import { admitFormSend } from "@ziffr/core/form-pace";
import { undoOffers, type UndoOffer } from "@ziffr/core/undo-offer";
import { undoValue } from "@ziffr/core/undo-value";
import { Refused } from "@ziffr/core/actor";
import { DemoReadOnly, DemoStale } from "@ziffr/core/demo";
import { handOverMetric } from "@ziffr/core/metric-owner";
import { archiveMetric as coreArchiveMetric, restoreMetric as coreRestoreMetric } from "@ziffr/core/archived-metrics";
import { setMetricHidden as coreSetMetricHidden } from "@ziffr/core/hidden-metrics";
import { sameNamedMetrics as coreSameNamedMetrics } from "@ziffr/core/metric-name-check";
import { setAskNote, setMetricSources as coreSetMetricSources, updateMetricDetails as coreUpdateMetricDetails, type MetricDetails, removeSeriesRows as coreRemoveSeriesRows, saveSeriesRows as coreSaveSeriesRows } from "@ziffr/core/metrics";

/** The Metric's owner or an Editor saves rows edited in the targets table; the core checks every row. */
export async function saveSeriesRows(metricId: number, kind: "target" | "projection", rows: { period: string; value: number }[], note: string) {
  return attemptAsVisitor("series-actions:saveSeriesRows", async () => {
    // In a demo visit the core counts the NEW rows against the address's share, after it has limited the call to 60 rows.
    const r = await coreSaveSeriesRows(await currentActor(), Number(metricId), kind, rows, String(note ?? ""));
    revalidatePath("/", "layout");
    return r;
  });
}

/** The Metric's owner or an Editor removes saved rows from the targets table, by period; the core checks every period. */
export async function removeSeriesRows(metricId: number, kind: "target" | "projection", periods: string[]) {
  return attemptAsVisitor("series-actions:removeSeriesRows", async () => {
    const r = await coreRemoveSeriesRows(await currentActor(), Number(metricId), kind, periods);
    revalidatePath("/", "layout");
    return r;
  });
}

/** An Owner, an Admin or the Metric's owner archives it (GLOSSARY: Archived Metric); the core checks who. */
export async function archiveMetric(metricId: number) {
  return attemptAsVisitor("series-actions:archiveMetric", async () => {
    const r = await coreArchiveMetric(await currentActor(), Number(metricId));
    revalidatePath("/", "layout");
    return r;
  });
}

/** The Metric's owner or an Owner switches "Hide from lists" (GLOSSARY: Hidden Metric); the core decides who, and refuses in words naming what is in the way. */
export async function setMetricHidden(metricId: number, on: boolean) {
  return attemptAsVisitor("series-actions:setMetricHidden", async () => {
    const r = await coreSetMetricHidden(await currentActor(), Number(metricId), on === true);
    revalidatePath("/", "layout");
    return r;
  });
}

/** An Owner, an Admin or the Metric's owner brings an Archived Metric back; the core checks who. */
export async function restoreMetric(metricId: number) {
  return attemptAsVisitor("series-actions:restoreMetric", async () => {
    const r = await coreRestoreMetric(await currentActor(), Number(metricId));
    revalidatePath("/", "layout");
    return r;
  });
}

/** The Metric's owner or an Editor changes how its values may arrive; the core checks who and the list. */
export async function setMetricSources(metricId: number, sources: string[]) {
  return attemptAsVisitor("series-actions:setMetricSources", async () => {
    const r = await coreSetMetricSources(await currentActor(), Number(metricId), sources);
    revalidatePath("/", "layout");
    return r;
  });
}

/** The Metric's owner or an Editor changes its description; the core checks who and every field. */
export async function updateMetricDetails(metricId: number, details: MetricDetails) {
  return attemptAsVisitor("series-actions:updateMetricDetails", async () => {
    // A browser may send the Allowed range only once it is switched on for people (spec 0107); the core checks that only the owner does.
    if (details && (details.allowedMin !== undefined || details.allowedMax !== undefined)) assertRangeOnForPeople();
    await coreUpdateMetricDetails(await currentActor(), Number(metricId), details);
    revalidatePath("/", "layout");
  });
}

/** **Ask for a note…** on the ticked Metrics of the Metrics list; the core leaves out and counts those the person may
 * not change. */
export async function setAskNoteForMetrics(metricIds: number[], askNote: string) {
  return attempt(async () => {
    const r = await setAskNote(await currentActor(), Array.isArray(metricIds) ? metricIds.map(Number) : [], String(askNote));
    revalidatePath("/", "layout");
    return r;
  });
}

/** The Metric's owner, who also submits it, asks for its current Prompt now (spec 0021); the core checks who and how
 * often, and says where the Prompt went. */
export async function askMeNow(metricId: number): Promise<AskNowResult | { error: string }> {
  // Words for the person (asked a moment ago, not theirs to ask) come back as a value: production hides thrown ones.
  // In the demo the Prompt goes to the Outbox, where it can be answered as the person it went to (spec 0051).
  return attempt(() => inDemoVisit("series-actions:askMeNow", async () => {
    const r = await coreAskMeNow(await currentActor(), Number(metricId));
    revalidatePath("/", "layout");
    return r;
  }, { askNow: true }));
}

/** What the Record a value form shows after sending: the intake's own words, whether the value counted, `noteKept`
 * when its note was not saved, so the field keeps its words, and `ask`, the code under which a note asked for after
 * the value is saved. */
export type RecordedValue = { ok: boolean; detail: string; noteKept?: boolean; ask?: string; /** The value may be taken back (GLOSSARY: Undo). */ undo?: UndoOffer };

/** A Submitter records a value for a Metric from its page, through the same intake as their form link (In-period Aggregation,
 * Locks, Approvals, Retention); the core checks they submit it and reads the text, so only strings are taken here. */
export async function recordValue(metricId: number, input: { value: string; breakdown?: string; period?: string; note?: string; forToken?: number }): Promise<RecordedValue | { error: string }> {
  // A visitor's texts (the total, the Breakdown's labels) go through the text rules first (spec 0051).
  return attempt(() => inDemoVisit("series-actions:recordValue", async (visiting) => sendOwn(metricId, input?.period, (actor) => recordOwnValue(actor, Number(metricId), {
    value: demoTextForVisit(visiting, String(input?.value ?? ""), "name"), breakdown: demoTextForVisit(visiting, String(input?.breakdown ?? ""), "message"), period: input?.period ? String(input.period) : undefined,
    // The demo keeps no notes.
    note: !visiting && typeof input?.note === "string" ? input.note : undefined,
    ...(input?.forToken === undefined ? {} : { forToken: Number(input.forToken) }),
  }))));
}

/** A Submitter checks in on a Rating from its page: one Step and an optional note, recorded together through the same intake (Goal check-in, spec 0122). The core
 * checks the plan (`goals_ratings`), that they submit it and that the number is a Step of the Scale, so only a number, a period and a note are taken here. */
export async function recordCheckIn(metricId: number, input: { step: number; period?: string; note?: string; forToken?: number }): Promise<RecordedValue | { error: string }> {
  return attempt(() => inDemoVisit("series-actions:recordCheckIn", async (visiting) => sendOwn(metricId, input?.period, (actor) => coreRecordCheckIn(actor, Number(metricId), {
    step: Number(input?.step), period: input?.period ? String(input.period) : undefined,
    // The demo keeps no notes.
    note: !visiting && typeof input?.note === "string" ? input.note : undefined,
    ...(input?.forToken === undefined ? {} : { forToken: Number(input.forToken) }),
  }))));
}

/** The send both ways of recording share: the person's pace is held first, the page is refreshed after, and what may be undone comes back with the answer. */
async function sendOwn(metricId: number, period: string | undefined, record: (actor: Awaited<ReturnType<typeof currentActor>>) => Promise<Awaited<ReturnType<typeof recordOwnValue>>>): Promise<RecordedValue | { error: string }> {
  const actor = await currentActor();
  const pace = await admitFormSend(actor);
  if (!pace.ok) return { error: pace.message };
  try {
    const r = await record(actor);
    revalidatePath("/", "layout");
    const [undo] = r.ok && period ? await undoOffers(actor, Number(metricId), String(period)).catch((e) => { console.error("What may be undone could not be read:", e); return []; }) : [];
    return { ok: r.ok, detail: r.detail, ...(r.valueNote?.saved === false ? { noteKept: true } : {}), ...(r.ask ? { ask: r.ask } : {}), ...(undo ? { undo } : {}) };
  } finally { pace.done(); }
}

/** A Submitter takes back their own latest value (GLOSSARY: Undo), the one they were shown; the core checks that it is
 * theirs and everything else an Undo asks, and refuses in a demo. Only whether the period is empty again comes back. */
export async function undoRecordedValue(metric: string, period: string, recording: number): Promise<{ empty: boolean } | { error: string }> {
  return attempt(async () => {
    const r = await undoValue(await currentActor(), { metric: String(metric), period: String(period), recording: Number(recording) });
    revalidatePath("/", "layout");
    return { empty: Boolean(r.empty) };
  });
}

/** "Undo all": a Submitter takes back the values of one upload (GLOSSARY: Undo), one period at a time with the same
 * `undoValue` as a single Undo, so each period's own checks decide. Says how many were undone and, in one line, why the
 * others were not. At most 50 (what the page offers). */
export async function undoRecordedValues(metric: string, values: { period: string; recording: number }[]): Promise<{ undone: number; failed: number; reason: string | null } | { error: string }> {
  return attempt(async () => {
    if (!Array.isArray(values) || values.length < 1 || values.length > 50) throw new Refused("Choose up to 50 values to undo.");
    const actor = await currentActor();
    let undone = 0, failed = 0, reason: string | null = null;
    for (const v of values) {
      try {
        await undoValue(actor, { metric: String(metric), period: String(v?.period), recording: Number(v?.recording) });
        undone++;
      } catch (e) {
        // The undo was made and only reading it back failed (core words): it is undone, so it is counted so.
        if (e instanceof Error && e.message.startsWith("The value is undone")) { undone++; continue; }
        // The demo refuses the whole action with its one sentence, as a single Undo does, not once per period.
        if (e instanceof DemoReadOnly || e instanceof DemoStale) throw e;
        failed++;
        // Only a refusal says why in plain words; anything else is kept in the log.
        if (e instanceof Refused) reason ??= e.message; else { console.error("Undo all:", e); reason ??= "Something went wrong. Try again."; }
      }
    }
    revalidatePath("/", "layout");
    return { undone, failed, reason };
  });
}

/** Metrics the person sees that already have this name, to warn before a Metric gets it (a warning, not a refusal). */
export async function sameNamedMetrics(name: string, exceptMetricId?: number) {
  return attempt(async () => coreSameNamedMetrics(await currentActor(), String(name ?? ""), exceptMetricId === undefined ? undefined : Number(exceptMetricId)));
}

/** The Metric's owner, an Owner or an Admin hands it to another Member (GLOSSARY: Metric Owner); the core checks who. */
export async function handOverMetricTo(metricId: number, toId: string) {
  return attempt(async () => {
    await handOverMetric(await currentActor(), Number(metricId), String(toId));
    revalidatePath("/", "layout");
  });
}
