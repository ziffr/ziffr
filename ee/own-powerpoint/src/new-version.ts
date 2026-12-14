// A new version of an Own PowerPoint (spec 0118, ticket 9; GLOSSARY: Own PowerPoint, Fill Spot): the stored file is
// replaced and its Fill Spots are carried to the places of the new one that are certainly the same. The rule is strict on
// purpose: dropping a choice costs a click, carrying it to another number puts a wrong figure on a slide. A slide is the
// same when all its words are, numbers in them included: only paragraphs of bare figures and date words may differ, the
// dates keeping their earlier and later order. A table's heading rows keep their numbers and its first column also its dates. A place on it is the same when its shape, cell, paragraph, order in the paragraph and
// old text are. A chart needs its kind, title and series names; unnamed series need
// the same data too. Where two slides cannot be told apart, nothing is carried. Only the uploader, as for every operation.
// A paid feature (Ziffr Business License, see ../../LICENSE).
import { type Actor, Refused } from "@ziffr/core/actor";
import { audit } from "@ziffr/core/audit-log";
import { db } from "@ziffr/core/db";
import { assertFeature } from "@ziffr/core/feature-access";
import type { ListedPlace, ListedSlide, SlideText } from "@ziffr/core/pptx/list";
import { listPptxInWorker } from "@ziffr/core/pptx/in-worker";
import { scanText } from "@ziffr/core/pptx/scan";
import { sealRow } from "@ziffr/core/sealed-columns";
import { type FillSpot, readOwnFile, refKey, refusing } from "./fill-spots";
import { assertMay, checked, fileId, type Incoming, NOT_FOUND, OWN_POWERPOINT_LIMITS, row } from "./own-powerpoint";
import { inSlot, receiving } from "./slots";

/** What became of the choices. The names are from the person's own file; the lists are cut, the counts are not. */
export type NewVersionReport = { kept: number; dropped: string[]; droppedCount: number; added: string[]; addedCount: number };

const LISTED = 100;

type ChartPlace = Extract<ListedPlace, { holds: "chart" }>;

/** A chart's title with the date words in it blanked; a number stays, as it may name what is drawn. */
const unperioded = (title: string) => scanText(title).reduceRight((text, f) => (f.holds === "number" ? text : text.slice(0, f.start) + "@" + text.slice(f.start + f.old.length)), title);

const charts = (slide: ListedSlide) => slide.places.filter((p): p is ChartPlace => p.holds === "chart");
const at = (t: SlideText) => JSON.stringify([t.shape, t.row, t.column, t.paragraph]);
const chartName = (c: ChartPlace) => [c.ref.shape, c.kind, unperioded(c.title ?? ""), c.series.map((s) => [s.index, s.name])];

/** Which of the slide's date words are earlier or later than which, among words written the same way: each word's rank,
 * so that dates moving on together change nothing and two that change places do. */
function dateOrder(dates: SlideText["dates"]): [string, number][] {
  const values = new Map<string, Set<number>>();
  for (const [kind, value] of dates) (values.get(kind) ?? values.set(kind, new Set()).get(kind)!).add(value);
  const ranks = new Map([...values].map(([kind, set]) => [kind, new Map([...set].sort((a, b) => a - b).map((v, i) => [v, i]))]));
  return dates.map(([kind, value]) => [kind, ranks.get(kind)!.get(value)!]);
}

/** A slide as it stands, and with what changes from period to period blanked. */
function prints(slide: ListedSlide) {
  const texts = (slide.texts ?? []).map((t) => [at(t), t] as const).sort((a, b) => a[0].localeCompare(b[0]));
  const drawn = charts(slide).map((c) => ({ name: chartName(c), data: [c.categories, c.series.map((s) => s.values)] })).sort((a, b) => String(a.name[0]).localeCompare(String(b.name[0])));
  return {
    exact: JSON.stringify([texts.map(([key, t]) => [key, t.exact]), drawn]),
    alike: JSON.stringify([texts.map(([key, t]) => [key, t.alike]), dateOrder(texts.flatMap(([, t]) => t.dates)), drawn.map((d) => d.name)]),
    // Without a single word there is nothing to know a slide by but its figures.
    worded: texts.some(([, t]) => t.worded) || drawn.some((d) => /\p{L}/u.test(JSON.stringify([d.name[2], d.name[3]]))),
  };
}

/** Which slide of the new file each old slide is; none where that is not certain. */
function sameSlides(before: ListedSlide[], after: ListedSlide[]): (ListedSlide | undefined)[] {
  const old = before.map(prints);
  const now = after.map(prints);
  // Each list is indexed once, so that the work grows with the number of slides and not with its square.
  const index = (list: typeof old, key: "exact" | "alike") => {
    const found = new Map<string, number[]>();
    list.forEach((p, i) => (found.get(p[key]) ?? found.set(p[key], []).get(p[key])!).push(i));
    return found;
  };
  const [oldExact, nowExact, oldAlike, nowAlike] = [index(old, "exact"), index(now, "exact"), index(old, "alike"), index(now, "alike")];
  return old.map((print, i) => {
    const exact = nowExact.get(print.exact);
    if (exact) {
      // Twins that are identical in every word and figure keep their place, as long as there are as many as before.
      if (oldExact.get(print.exact)!.length !== exact.length) return undefined;
      return exact.length === 1 ? after[exact[0]] : now[i]?.exact === print.exact ? after[i] : undefined;
    }
    const alike = nowAlike.get(print.alike);
    return print.worded && alike?.length === 1 && oldAlike.get(print.alike)!.length === 1 ? after[alike[0]] : undefined;
  });
}

/** What a text place is known by on its slide: its paragraph, which of the paragraph's numbers and dates it is counted
 * from the left, what it holds and its old text. */
function keys(slide: ListedSlide): (place: ListedPlace) => string | undefined {
  const order = new Map((slide.texts ?? []).map((t) => [at(t), new Map(t.starts.map((start, nth) => [start, nth]))]));
  return (place) => {
    const ref = place.ref;
    if (ref.kind === "chart") return undefined;
    const paragraph = JSON.stringify([ref.shape, ref.kind === "cell" ? ref.row : undefined, ref.kind === "cell" ? ref.column : undefined, ref.paragraph]);
    const nth = order.get(paragraph)?.get(ref.start);
    return nth === undefined ? undefined : JSON.stringify([paragraph, nth, place.holds, ref.old]);
  };
}

/** Series that say what they are: named, each differently, and not by PowerPoint's own counting. */
const named = (c: ChartPlace) => c.series.every((s) => s.name.trim() && !/^(series|datenreihe|reihe|série|serie)\s*\d*$/i.test(s.name.trim())) && new Set(c.series.map((s) => s.name)).size === c.series.length;

/** Finds the place of the new slide that certainly is an old one; the new slide is indexed once. */
function matcher(newSlide: ListedSlide) {
  const key = keys(newSlide);
  const texts = new Map(newSlide.places.map((p) => [key(p), p]));
  const drawn = new Map(charts(newSlide).map((c) => [JSON.stringify(chartName(c)), c]));
  return (place: ListedPlace, oldKey: (place: ListedPlace) => string | undefined): ListedPlace | undefined => {
    if (place.holds === "chart") {
      const c = drawn.get(JSON.stringify(chartName(place)));
      return c && (named(place) || JSON.stringify([c.categories, c.series]) === JSON.stringify([place.categories, place.series])) ? c : undefined;
    }
    const was = oldKey(place);
    return was === undefined ? undefined : texts.get(was);
  };
}

const words = (slide: number, place: ListedPlace) =>
  `Slide ${slide}, ${place.holds === "chart" ? (place.title ?? place.name) : `${place.name}: ${place.ref.old}`}`;

/** The stored choices moved to the new file's places, and what a person is told about the rest. Pure. */
export function carryOver(before: ListedSlide[], spots: FillSpot[], after: ListedSlide[]): { spots: FillSpot[]; report: NewVersionReport } {
  const slides = sameSlides(before, after);
  const found = new Map<string, { slide: number; place: ListedPlace; now?: ListedPlace }>();
  const taken = new Set<ListedPlace>();
  const matchers = new Map<ListedSlide, ReturnType<typeof matcher>>();
  before.forEach((slide, i) => {
    const target = slides[i];
    let match = target && matchers.get(target);
    if (target && !match) matchers.set(target, (match = matcher(target)));
    const key = keys(slide);
    for (const place of slide.places) {
      const now = match?.(place, key);
      if (now) taken.add(now);
      found.set(refKey(place.ref), { slide: slide.slide, place, now });
    }
  });
  const carried: FillSpot[] = [];
  const dropped: string[] = [];
  for (const spot of spots) {
    const one = found.get(refKey(spot.ref));
    if (one?.now && one.now.holds === spot.holds) carried.push({ ...spot, ref: one.now.ref } as FillSpot);
    else dropped.push(one ? words(one.slide, one.place) : `Slide ${spot.ref.slide}, a place that is gone`);
  }
  const added = after.flatMap((s) => s.places.filter((p) => !taken.has(p)).map((p) => words(s.slide, p)));
  return { spots: carried, report: { kept: carried.length, dropped: dropped.slice(0, LISTED), droppedCount: dropped.length, added: added.slice(0, LISTED), addedCount: added.length } };
}

/** Puts a new version in place of one of the person's files; no history is kept. Choices stay where the place certainly
 * is the same, and the answer says what was dropped and what is new. */
export async function replaceOwnPowerpoint(actor: Actor, id: unknown, upload: Incoming): Promise<NewVersionReport> {
  assertMay(actor);
  await assertFeature(actor, "own_powerpoint");
  const own = fileId(id);
  const { data: there, error: unread } = await db().from("own_powerpoints").select("id")
    .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("id", own).maybeSingle();
  if (unread) throw new Error("Your PowerPoint files could not be read.");
  if (!there) throw new Refused(NOT_FOUND);
  const file = checked(await receiving(actor.personId, OWN_POWERPOINT_LIMITS, async () => (typeof upload === "function" ? upload() : upload)));
  return inSlot(actor.personId, "upload", OWN_POWERPOINT_LIMITS, async () => {
    // Listing opens the file within every limit: what cannot be listed is not stored.
    const after = await refusing(() => listPptxInWorker(file.bytes));
    const old = await readOwnFile(actor, own);
    // A stored file that no longer opens (a limit made stricter) must still be replaceable; it carries nothing.
    const before = await refusing(() => listPptxInWorker(old.bytes)).catch((error: unknown) => {
      if (error instanceof Refused) return [] as ListedSlide[];
      throw error;
    });
    const { spots, report } = carryOver(before, old.spots, after);
    const kept = spots.length ? (await sealRow("own_powerpoints", actor.workspaceId, { id: own, spots: JSON.stringify(spots) })).spots : null;
    // Only over the version that was compared.
    const { data, error } = await db().from("own_powerpoints").update({ ...(await row(actor, own, file)), spots: kept, updated_at: new Date().toISOString() })
      .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("id", own).eq("updated_at", old.updatedAt).select("id");
    if (error) {
      // The code only: the message could quote the row.
      console.error("An Own PowerPoint could not be kept:", error.code);
      throw new Error("The file could not be kept.");
    }
    if (!data?.length) throw new Refused("This file changed meanwhile. Open it again.");
    await audit(actor, { kind: "own_powerpoint.replaced" });
    return report;
  });
}
