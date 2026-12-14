// Fill Spots of an Own PowerPoint (spec 0118, ticket 6; GLOSSARY: Fill Spot, Period Rule): listing the fillable places of a
// person's own file, and keeping which Metric and Period Rule each takes. Only the uploader, never a Guest, an Access Key
// or the demo. A Metric is accepted only when the person may see it; one they no longer see is kept but answered as null,
// so nothing about it reaches the browser. The mapping is sealed with the Workspace Key beside the file.
// A paid feature (Ziffr Business License, see ../../LICENSE).
import { visibleMetricIds } from "@ziffr/core/access";
import { type Actor, Refused } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { assertFeature } from "@ziffr/core/feature-access";
import type { ListedPlace, ListedSlide, PlaceRef } from "@ziffr/core/pptx/list";
import { listPptxInWorker, PptxTooHeavy } from "@ziffr/core/pptx/in-worker";
import type { NumberFormat } from "@ziffr/core/pptx/places";
import { PptxRefused } from "@ziffr/core/pptx/xml";
import { openRows, sealRow } from "@ziffr/core/sealed-columns";
import { getMetrics } from "@ziffr/core/workspace-data";
import { NUMBER_STYLES } from "@ziffr/figures";
import { assertMay, fileId, NOT_FOUND, OWN_POWERPOINT_LIMITS } from "./own-powerpoint";
import { inSlot } from "./slots";

/** Which figure a number takes, relative to the chosen Period. */
export const PERIOD_RULES = ["chosen", "before", "year-before", "change-before", "change-year-before", "target"] as const;
/** A Period Rule. A date word takes one of the first three. */
export type PeriodRule = (typeof PERIOD_RULES)[number];

type TextRef = Exclude<PlaceRef, { kind: "chart" }>;
type ChartRef = Extract<PlaceRef, { kind: "chart" }>;

/** One place mapped. `metric` null: a Metric the person no longer sees (when read), or "keep the one stored" (when saved). */
export type FillSpot =
  | { holds: "number"; ref: TextRef; metric: number | null; rule: PeriodRule; change?: "difference" | "percent"; format?: NumberFormat }
  | { holds: "period"; ref: TextRef; rule: "chosen" | "before" | "year-before" }
  | { holds: "chart"; ref: ChartRef; series: { index: number; metric: number | null }[] };

const MAX_SPOTS = 1000;
const BAD = "These choices do not fit this file. Open it again.";
const UNSEEN = "Choose a Metric you can see.";

/** One of the person's own files with its bytes and stored mapping. */
export async function readOwnFile(actor: Actor, id: unknown): Promise<{ id: string; name: string; bytes: Uint8Array; spots: FillSpot[]; updatedAt: string }> {
  const own = fileId(id);
  const { data, error } = await db().from("own_powerpoints").select("id, name, content, spots, updated_at")
    .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("id", own);
  if (error) throw new Error("Your PowerPoint files could not be read.");
  const [row] = await openRows("own_powerpoints", actor.workspaceId, data);
  if (!row) throw new Refused(NOT_FOUND);
  if (typeof row.content !== "string") throw new Error("Your PowerPoint file could not be opened.");
  const file = {
    id: own,
    name: (row.name as string | null) ?? "A PowerPoint.pptx",
    spots: typeof row.spots === "string" ? (JSON.parse(row.spots) as FillSpot[]) : [],
    updatedAt: row.updated_at as string,
  };
  // The bytes are not listed among its keys, for the same reason as the filled file of pptx/in-worker.ts.
  return Object.defineProperty(file as typeof file & { bytes: Uint8Array }, "bytes", { value: Buffer.from(row.content, "base64"), enumerable: false });
}

/** The stored mapping of one of the person's files, without opening the file itself. */
async function readOwnSpots(actor: Actor, id: unknown): Promise<FillSpot[]> {
  const { data, error } = await db().from("own_powerpoints").select("id, spots")
    .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("id", fileId(id));
  if (error) throw new Error("Your PowerPoint files could not be read.");
  const [row] = await openRows("own_powerpoints", actor.workspaceId, data);
  if (!row) throw new Refused(NOT_FOUND);
  return typeof row.spots === "string" ? (JSON.parse(row.spots) as FillSpot[]) : [];
}

/** Turns the parser's refusals into ones a person is told. */
export async function refusing<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof PptxRefused || error instanceof PptxTooHeavy) throw new Refused(error.message);
    throw error;
  }
}

/** The ids of the Metrics of this Workspace the person may see, with their period. */
export async function seenMetrics(actor: Actor): Promise<Map<number, { name: string; period: string }>> {
  const metrics = await getMetrics(actor.workspaceId);
  const ids = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
  return new Map(metrics.filter((m) => ids.has(m.id)).map((m) => [m.id, { name: m.name, period: m.period }]));
}

/** The fillable places of one of the person's files, and what is left as typed. */
export async function listOwnPowerpointPlaces(actor: Actor, id: unknown): Promise<ListedSlide[]> {
  assertMay(actor);
  await assertFeature(actor, "own_powerpoint");
  // The place is taken first, so no more files are read and opened at once than may be listed at once.
  return inSlot(actor.personId, "read", OWN_POWERPOINT_LIMITS, async () => {
    const file = await readOwnFile(actor, id);
    return refusing(() => listPptxInWorker(file.bytes));
  });
}

/** A Metric the person does not see any more is answered as null, so nothing about it reaches the browser. */
function masked(spot: FillSpot, seen: Map<number, unknown>): FillSpot {
  const shown = (metric: number | null) => (metric !== null && seen.has(metric) ? metric : null);
  if (spot.holds === "number") return { ...spot, metric: shown(spot.metric) };
  if (spot.holds === "chart") return { ...spot, series: spot.series.map((x) => ({ index: x.index, metric: shown(x.metric) })) };
  return spot;
}

/** The stored Fill Spots of one file. A Metric the person does not see any more is answered as null. */
export async function getFillSpots(actor: Actor, id: unknown): Promise<FillSpot[]> {
  assertMay(actor);
  await assertFeature(actor, "own_powerpoint");
  const spots = await readOwnSpots(actor, id);
  const seen = await seenMetrics(actor);
  return spots.map((s) => masked(s, seen));
}

type Listed<H> = Extract<ListedPlace, { holds: H }>;
type Stored<H> = Extract<FillSpot, { holds: H }> | null;

/** One place as the mapping screen shows it, with what is stored for it. A chart carries its series' names, not its figures. */
export type MappingPlace =
  | (Listed<"number"> & { spot: Stored<"number"> })
  | (Listed<"period"> & { spot: Stored<"period"> })
  | { holds: "chart"; name: string; title?: string; kind: string; ref: ChartRef; series: { index: number; name: string }[]; spot: Stored<"chart"> };

/** What the mapping screen shows of one file. */
export type MappingScreen = {
  name: string;
  /** Which version of the file this is; sent back with the choices, so none is saved onto a newer file. */
  version: string;
  slides: { slide: number; title?: string; places: MappingPlace[]; left: ListedSlide["left"] }[];
  /** Only the Metrics this person may see. */
  metrics: { id: number; name: string; period: string }[];
};

/** Everything the mapping screen needs, from one reading of the file. */
export async function mappingScreen(actor: Actor, id: unknown): Promise<MappingScreen> {
  assertMay(actor);
  await assertFeature(actor, "own_powerpoint");
  return inSlot(actor.personId, "read", OWN_POWERPOINT_LIMITS, async () => {
    const file = await readOwnFile(actor, id);
    const slides = await refusing(() => listPptxInWorker(file.bytes));
    const seen = await seenMetrics(actor);
    const stored = new Map(file.spots.map((s) => [refKey(s.ref), masked(s, seen)]));
    return {
      name: file.name,
      version: file.updatedAt,
      slides: slides.map(({ slide, title, places, left }) => ({
        slide,
        title,
        left,
        places: places.map((p): MappingPlace => {
          const spot = stored.get(refKey(p.ref)) ?? null;
          if (p.holds === "chart") return { holds: "chart", name: p.name, title: p.title, kind: p.kind, ref: p.ref, series: p.series.map((s) => ({ index: s.index, name: s.name })), spot: spot?.holds === "chart" ? spot : null };
          if (p.holds === "number") return { ...p, spot: spot?.holds === "number" ? spot : null };
          return { ...p, spot: spot?.holds === "period" ? spot : null };
        }),
      })),
      metrics: [...seen].map(([metric, m]) => ({ id: metric, name: m.name, period: m.period })).sort((a, b) => a.name.localeCompare(b.name)),
    };
  });
}

/** One place's identity in its file. */
export const refKey = (ref: PlaceRef): string =>
  JSON.stringify(ref.kind === "chart" ? [ref.kind, ref.slide, ref.shape] : [ref.kind, ref.slide, ref.shape, ref.paragraph, ref.start, ref.old, ...(ref.kind === "cell" ? [ref.row, ref.column] : [])]);

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A Number shape as corrected by the person, held to what can be written. */
function format(value: unknown): NumberFormat {
  if (!isObject(value)) throw new Refused(BAD);
  const { decimals, style, before, after, scale, group, change, minus } = value;
  const word = (v: unknown) => v === undefined || (typeof v === "string" && v.length <= 20 && !/[\p{Cc}\p{Cs}]/u.test(v));
  const flag = (v: unknown) => v === undefined || typeof v === "boolean";
  if (!Number.isInteger(decimals) || (decimals as number) < 0 || (decimals as number) > 20 || !(NUMBER_STYLES as readonly unknown[]).includes(style)) throw new Refused(BAD);
  if (!word(before) || !word(after) || !flag(group) || !flag(change)) throw new Refused(BAD);
  if (scale !== undefined && ![1, 1e3, 1e6, 1e9, 1e12].includes(scale as number)) throw new Refused(BAD);
  if (minus !== undefined && !["-", "\u2212", "\u2013"].includes(minus as string)) throw new Refused(BAD);
  return { decimals, style, before, after, scale, group, change, minus } as NumberFormat;
}

/** The sent choices held against the listed places and the Metrics the person sees; refs come from the file, never from the input. */
function checked(input: unknown, slides: ListedSlide[], seen: Map<number, { period: string }>, stored: FillSpot[]): FillSpot[] {
  if (!Array.isArray(input) || input.length > MAX_SPOTS) throw new Refused(BAD);
  const places = new Map<string, ListedPlace>(slides.flatMap((s) => s.places.map((p) => [refKey(p.ref), p] as const)));
  const before = new Map(stored.map((s) => [refKey(s.ref), s]));
  const done = new Set<string>();
  const metricOf = (sent: unknown, kept: number | null | undefined): number => {
    if (sent === null && typeof kept === "number") return kept;
    if (typeof sent !== "number" || !seen.has(sent)) throw new Refused(UNSEEN);
    return sent;
  };
  return input.map((spot): FillSpot => {
    if (!isObject(spot) || !isObject(spot.ref)) throw new Refused(BAD);
    const key = refKey(spot.ref as PlaceRef);
    const place = places.get(key);
    if (!place || place.holds !== spot.holds || done.has(key)) throw new Refused(BAD);
    done.add(key);
    const old = before.get(key);
    if (place.holds === "period") {
      const rule = spot.rule;
      if (rule !== "chosen" && rule !== "before" && rule !== "year-before") throw new Refused(BAD);
      return { holds: "period", ref: place.ref, rule };
    }
    if (place.holds === "number") {
      const rule = spot.rule as PeriodRule;
      if (!PERIOD_RULES.includes(rule)) throw new Refused(BAD);
      const changing = rule === "change-before" || rule === "change-year-before";
      if (changing && spot.change !== "difference" && spot.change !== "percent") throw new Refused(BAD);
      return {
        holds: "number", ref: place.ref, rule, metric: metricOf(spot.metric, old?.holds === "number" ? old.metric : undefined),
        ...(changing ? { change: spot.change as "difference" | "percent" } : {}),
        ...(spot.format === undefined ? {} : { format: format(spot.format) }),
      };
    }
    // A Metric for every series of the chart, all counted by the same period: the labels are the same for all of them.
    const sent = spot.series;
    if (!Array.isArray(sent) || sent.length !== place.series.length) throw new Refused("Choose a Metric for every series of the chart.");
    const series = place.series.map(({ index }) => {
      const one = sent.find((x) => isObject(x) && x.index === index) as Record<string, unknown> | undefined;
      if (!one) throw new Refused("Choose a Metric for every series of the chart.");
      return { index, metric: metricOf(one.metric, old?.holds === "chart" ? old.series.find((x) => x.index === index)?.metric : undefined) };
    });
    if (new Set(series.flatMap((x) => seen.get(x.metric!)?.period ?? [])).size > 1) throw new Refused("The Metrics of one chart need the same period.");
    return { holds: "chart", ref: place.ref, series };
  });
}

/** Keeps which figure goes where, in place of what was kept before. */
export async function saveFillSpots(actor: Actor, id: unknown, input: unknown, version?: unknown): Promise<void> {
  assertMay(actor);
  await assertFeature(actor, "own_powerpoint");
  await inSlot(actor.personId, "read", OWN_POWERPOINT_LIMITS, async () => {
    const file = await readOwnFile(actor, id);
    if (version !== undefined && version !== file.updatedAt) throw new Refused("This file has a new version. Open it again.");
    const slides = await refusing(() => listPptxInWorker(file.bytes));
    const spots = checked(input, slides, await seenMetrics(actor), file.spots);
    const text = JSON.stringify(spots);
    // Sealed text is about four thirds of the plain: well inside the column's 2 MB.
    if (Buffer.byteLength(text) > 1_000_000) throw new Refused("That is too many choices for one file.");
    const sealed = await sealRow("own_powerpoints", actor.workspaceId, { id: file.id, spots: text });
    // Only onto the file these places were read from: a replaced file keeps none.
    const { data, error } = await db().from("own_powerpoints").update({ spots: sealed.spots })
      .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("id", file.id).eq("updated_at", file.updatedAt).select("id");
    if (error) {
      console.error("Fill Spots could not be kept:", error.code);
      throw new Error("The choices could not be kept.");
    }
    if (!data?.length) throw new Refused(BAD);
  });
}
