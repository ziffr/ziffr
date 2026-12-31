// What one person reads of a deck Ziffr made (GLOSSARY: Deck, Deck Description, Share; spec 0069). The viewer, the PDF
// and the downloads are made from this answer and nothing else, so what is not in it reaches no screen and no file.
import { captureNotes } from "./kept-notes";
import type { MissingShown } from "./missing-rules";
import type { DeckDescription } from "@ziffr/pack/deck-description";
import { withWorkspaceDay } from "./workspace-clock";
import { visibleToPrograms, getCanvasData, visibleDecks, visibleMetricIds, type DeckAccess } from "./access";
import { Forbidden, Refused, type Actor } from "./actor";
import { db } from "./db";
import { withoutKeptInDocument } from "./deck-content";
import { describedDeck, describedMetricIds } from "./deck-form";
import { slidesForRecipient } from "./deck-mail-recipient";
import { restsOnTotal } from "./totals";
import { latestPoint } from "./deck-drawing/slides/listed";
import { cutSlide, isSectionSlide, lateAmong, SECTION_SUMMARY_SLIDE, slidesFor, widgetsOfSlides, withoutLoneSummary } from "./deck-sections";
import { lateForSections } from "./section-late";
import { partIsCut, partIsSection, readKeptSlides, type KeptDrawn } from "./deck-kept-slides";
import { fontSet, inFontSet, withFontSet } from "./font-sets";
import { themeFor } from "./themes";
import { oldDeckWords, oldSlidesFor, type OldDeckSlide } from "./old-deck";
import { withoutUnseenInputs } from "./formula";
import { seenList } from "./total-lists";
import type { CanvasData, Metric, Theme } from "./types";
import { offeredForDeck } from "./offered-copies";
import { insideOnly } from "./outsider-cut";
import { deckMetricIds } from "./visibility";
import { getMetrics } from "./workspace-data";

/** What a deck whose slides Ziffr does not read is refused with. */
export const NOT_A_MADE_DECK = "Ziffr cannot read this deck's slides as slides it makes.";

/** A made deck as one person gets it: the slides they are sent, the data of those slides' Metrics, and how many slides
 * are left out because they list a Metric the person does not see. */
export type ReadDeck = {
  /** `fontSet` is the deck's own pick, for the picker of whoever may change the deck: a Viewer is never told it. */
  deck: { id: number; name: string; role: DeckAccess["role"]; themeId: number | null; fontSet?: string | null; revision?: string; footer: string | null; description: DeckDescription };
  data: CanvasData;
  /** The Offered Metrics the drawn slides list, kept apart from `data` (spec 0100 decision 3); only `drawMadeDeck` lays it over. */
  offered?: { metrics: Metric[]; series: CanvasData["series"]; breakdowns: CanvasData["breakdowns"] };
  leftOut: number;
  /** How many of the left-out slides are left out only because of who a Deck Mail goes to (deck-mail-recipient.ts). */
  keptFromRecipient?: number;
  /** How many of the left-out slides list an Offered Metric that is no longer available to this person: they read "No longer available" (spec 0088 D5). */
  offeredGone: number;
  /** How many of the left-out slides list more Offered Metrics than a Deck may hold (20): a Deck saved over the cap before shows its first 20 and says so. */
  tooMany: number;
  /** By slide id, the names of the Workspaces whose Offered Metrics the slide shows now ("Alder, Birch"): for the "Offered by" line. Only slides that are drawn have an entry. */
  offeredBy: Record<string, string>;
  /** By slide id, what each `snapshot` slide sent is drawn from: the kept numbers of its Metrics only. A `snapshot` slide
   * without an entry here is of a deleted Snapshot. The description itself never names a Metric of a Snapshot. */
  kept?: Record<string, KeptDrawn>;
};

/** The entries of a by-Metric record that belong to these Metrics. */
const pick = <T>(record: Record<number, T>, ids: ReadonlySet<number>): Record<number, T> => Object.fromEntries(Object.entries(record).filter(([id]) => ids.has(Number(id)))) as Record<number, T>;

/** The person's data cut to the Metrics of the slides they are sent (rule 3): their numbers and the Theme, and nobody's
 * name, nothing to act on and nothing to place. Descriptions and Calculation Notes stay: the definitions slide shows
 * them to people inside the Workspace. */
function cutTo(full: CanvasData, ids: ReadonlySet<number>, themeId: number | null, noted: ReadonlySet<number> = new Set()): CanvasData {
  const metrics = full.metrics.filter((m) => ids.has(m.id));
  const slugs = new Set(metrics.map((m) => m.slug));
  const series = Object.fromEntries(Object.entries(full.series).filter(([slug]) => slugs.has(slug)));
  const periodsOf = (id: number) => (series[metrics.find((m) => m.id === id)?.slug ?? ""] ?? []).map((p) => p.period);
  // A Total's list names only the Metrics these slides show.
  const lists = Object.entries(pick(full.totalLists ?? {}, ids)).map(([id, list]) => [id, seenList(list, (m) => ids.has(m), periodsOf)]);
  return {
    viewer: full.viewer,
    // A formula names no Metric the slides do not list: one it has gained since is not opened.
    metrics: withoutUnseenInputs(metrics, slugs),
    series,
    targets: pick(full.targets, ids),
    projections: pick(full.projections, ids),
    condensed: pick(full.condensed ?? {}, ids),
    // Only the shown Goal tiles' note extracts: a first sentence of a note, no author (rule 3).
    ...(full.goals ? { goals: pick(full.goals, ids) } : {}),
    breakdowns: pick(full.breakdowns, ids),
    pending: pick(full.pending, ids),
    ...(full.soFar ? { soFar: pick(full.soFar, ids) } : {}),
    ...(full.provisional ? { provisional: pick(full.provisional, ids) } : {}),
    // A Snapshot's data is dated the day after its period ended.
    ...(full.today ? { today: full.today } : {}),
    locked: pick(full.locked, ids),
    // Which of the shown Metrics have a value late, for the line of a Section.
    ...lateAmong(full, (id) => ids.has(id)),
    ...(lists.length ? { totalLists: Object.fromEntries(lists) } : {}),
    themes: full.themes.filter((t) => t.id === themeId || t.is_default).map((t) => ({ ...t, owner_id: "" })),
    people: [],
    openActions: {},
    ...(full.notSetUp ? { notSetUp: full.notSetUp } : {}),
    submitters: {},
    templates: [],
    designs: [],
    groups: [],
    canEditThemes: false,
    yearStart: full.yearStart,
    numberStyle: full.numberStyle,
    attainmentMethod: full.attainmentMethod,
    ...(full.plan ? { plan: full.plan } : {}),
    ...(full.notes ? notesSent(full.notes, noted) : {}),
  };
}

/** The notes of the Metrics whose table slide shows them, as a reader gets them: the words for the column, without the note's id or who wrote it (rule 3). */
function notesSent(notes: NonNullable<CanvasData["notes"]>, noted: ReadonlySet<number>): Pick<CanvasData, "notes"> {
  const sent = Object.entries(pick(notes, noted)).map(([id, periods]) => [id, Object.fromEntries(Object.entries(periods).map(([period, rows]) => [period, rows.map((n) => ({ id: 0, words: n.words, author: "", correctedBy: null, at: "", addedLater: false, writtenWhenItShowed: null }))]))]);
  return sent.length ? { notes: Object.fromEntries(sent) } : {};
}

/** The Metrics of the table slides with "What is behind it" switched on. */
const notedOn = (slides: readonly DeckDescription["slides"][number][]) => new Set(slides.flatMap((s) => (s.type === "table" && (s.options as { notes?: boolean }).notes ? s.metrics : [])));

/** The Offered Metrics the slides list, as their own block (spec 0100 decision 3): never merged into `data`, which stays the Workspace's
 * own Metrics. Only the drawing lays it over. For a Guest (beyond members) the words meant for people inside are cut, as on every link. */
function offeredBlock(off: Awaited<ReturnType<typeof offeredForDeck>>, listed: ReadonlySet<number>, beyond: boolean): ReadDeck["offered"] {
  const used = (off?.metrics ?? []).filter((m) => listed.has(m.id)).map((m) => (beyond ? insideOnly(m) : m));
  if (!off || !used.length) return undefined;
  return {
    metrics: used,
    series: Object.fromEntries(used.map((m) => [m.slug, off.series[m.slug] ?? []])),
    breakdowns: Object.fromEntries(used.map((m) => [m.id, off.breakdowns[m.id] ?? {}])),
  };
}

/** What a deck read says when the database did not answer: an error to try again, never "there is no such deck" (#2240). */
const UNREAD = "The deck could not be read.";

/** The actor's role on a deck, or nothing. A failed read throws, for a deck that is there and one that is not alike, so
 * the error tells nobody that a deck exists. */
const roleOn = async (actor: Actor, id: number) => (await visibleDecks(actor.workspaceId, actor.personId, undefined, true)).find((d) => d.id === id)?.role;

/** What was missing of the Metrics on one slide, and nothing else of the box: a deck is sent only what its slide draws, without
 * who was asked. Nothing at all in a file mailed to an address (the caller leaves it out): what was missing is not for outsiders. */
function missingOn(missing: MissingShown | null, metrics: readonly number[]): MissingShown | null {
  const lines = (missing?.lines ?? []).flatMap((l) => (l.kind === "value" && metrics.includes(l.metricId) ? [{ ...l, people: [], since: [] }] : []));
  return missing && lines.length ? { at: missing.at, lines } : null;
}

/** Puts on a deck's data the note its table slides with "What is behind it" show: of each Metric the newest one of the shown (latest) period, as `actor` reads it. */
export async function withSlideNotes(actor: Actor, slides: readonly DeckDescription["slides"][number][], data: CanvasData): Promise<void> {
  const ids = notedOn(slides);
  if (!ids.size) return;
  const metrics = data.metrics.filter((m) => ids.has(m.id));
  const shown = Object.fromEntries(metrics.map((m) => { const point = latestPoint(m, data); return [m.slug, point ? [point] : []]; }));
  const notes = await captureNotes(actor, metrics, shown);
  if (notes) data.notes = Object.fromEntries(Object.entries(notes).map(([id, periods]) => [id, Object.fromEntries(Object.entries(periods).map(([period, rows]) => [period, rows.slice(0, 1)]))]));
}

/** A made deck as the actor may read it. A slide goes out whole or not at all: unless the actor sees every Metric it
 * lists, none of its headline, answers or title leaves here. Hidden slides go only to the owner and Editors, whose form
 * shows them again. Refused for anyone without a role on the deck, and for a deck whose slides Ziffr does not read.
 * `forFile`: the answer a PDF or PowerPoint is made from. A file leaves Ziffr, so an Offered Metric is read as `beyond` (the Offer's
 * beyond-members switch must be on), whoever asks, and carries only what an Offer carries: where it is off, a slide that lists it is
 * left out whole and counted, exactly as for a View Link (owner decision 2026-12-10). The screen's own read never sets it.
 * `mailTo`: the address a Deck Mail's file goes to; what that address may not be given of a closed Total is left out too. */
export async function readDeck(actor: Actor, id: number, opts: { forFile?: boolean; mailTo?: string } = {}): Promise<ReadDeck> {
  if (!Number.isSafeInteger(id)) throw new Forbidden();
  const role = await roleOn(actor, id);
  if (!role) throw new Forbidden();
  const { data: row, error } = await db().from("decks").select("name, theme_id, font_set, footer, document, made, updated_at").eq("id", id).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (error) throw new Error(UNREAD);
  if (!row) throw new Forbidden();
  const description = describedDeck(row.document, row.made);
  if (!description) throw new Refused(NOT_A_MADE_DECK);
  // A file for a recipient is drawn without hidden slides, so they neither count nor vouch for anything.
  const sent = description.slides.filter((s) => (role !== "viewer" && opts.mailTo === undefined) || !s.hidden);
  const listed = new Set(sent.flatMap((s) => s.metrics));
  const full = await withWorkspaceDay(actor.workspaceId, await getCanvasData(actor.workspaceId, actor.personId, { cells: [...listed], seriesOf: (visible) => visible.filter((m) => listed.has(m.id)).map((m) => m.id) }));
  // A Deck Mail carries no early number of anything that rests on a Total: its period is not judged for the recipient (spec 0058).
  if (opts.mailTo !== undefined && full.provisional) full.provisional = Object.fromEntries(Object.entries(full.provisional).filter(([id]) => !full.metrics.some((m) => m.id === Number(id) && restsOnTotal(m))));
  // A key or an assistant reads of the own Metrics only what a program may (no calculation closed to programs); an Offered one as `beyond` below.
  const forProgram = actor.viaKey ? await visibleToPrograms(actor.workspaceId, actor.personId, full.metrics) : null;
  const seen = new Set(full.metrics.map((m) => m.id).filter((m) => !forProgram || forProgram.has(m)));
  // "What is behind it" (spec 0064): the notes this reader may see, and only where a table slide shows them. A Deck Mail's
  // file carries none: what a recipient may read is not decided for notes.
  if (opts.mailTo === undefined) await withSlideNotes(actor, sent, full);
  // A Deck is live: an Offered Metric a slide lists is read now, as a member, through the one read function; once the Offer ended
  // (or never reached this person) the slide is left out whole, as for a Metric they do not see.
  // A Guest of the target is beyond members (D1): they read it only while the Offer's beyond-members switch is on.
  const outward = actor.role === "guest" || opts.forFile === true;
  const off = await offeredForDeck(actor, listed, outward ? "beyond" : "member");
  const offeredNow = new Set((off?.metrics ?? []).map((m) => m.id));
  // A Snapshot Part is asked for by the rules of opening its Snapshot: the deck's role opens nothing of it (spec 0061).
  const parts = await readKeptSlides(actor, sent);
  // A Section goes out cut to the cards whose every Metric they see: nothing says that there were others.
  const asPart = (s: DeckDescription["slides"][number]) => isSectionSlide(s) || (s.type === "snapshot" && partIsSection(parts.get(s.id)));
  const readable = slidesFor(sent.filter((s) => s.type !== "snapshot" || parts.has(s.id)).map((s) => (partIsCut(parts.get(s.id)) ? cutSlide(s) : s)), (m) => seen.has(m) || offeredNow.has(m), asPart);
  const slides = opts.mailTo === undefined ? readable : withoutLoneSummary(await slidesForRecipient(actor.workspaceId, opts.mailTo, readable, full, parts), asPart);
  // What a Section's line counts as late, for the person reading: among the Metrics they see and the slides show. Who has not answered is the team's: a file or a mail
  // leaves Ziffr, so it gets none, neither of today nor from a Snapshot.
  const outsiders = opts.forFile === true || opts.mailTo !== undefined;
  const late = outsiders ? undefined : await lateForSections(actor.workspaceId, widgetsOfSlides(slides), full.metrics);
  if (late) full.late = late;
  else if (outsiders) delete full.late;
  // The Summary holds nothing of its own, so it is never counted as left out.
  const given = new Set(slides.map((s) => s.id));
  const missing = sent.filter((s) => !given.has(s.id) && s.type !== SECTION_SUMMARY_SLIDE);
  const withheld = readable.filter((s) => !given.has(s.id) && s.type !== SECTION_SUMMARY_SLIDE).length;
  const kept = { ...description, slides };
  const offered = offeredBlock(off, new Set(describedMetricIds(kept)), outward);
  const themeId = (row.theme_id as number | null) ?? null;
  const fontPick = (row.font_set as string | null) ?? null;
  const drawn = Object.fromEntries([...parts].flatMap(([slideId, p]) => (p.deleted || !slides.some((s) => s.id === slideId) ? [] : [[slideId, {
    ...p.form, data: cutTo(outsiders ? { ...p.snapshot.data, late: undefined } : p.snapshot.data, new Set(p.form.metrics), themeId), name: p.snapshot.name, label: p.snapshot.label, takenAt: p.snapshot.takenAt, interim: p.snapshot.interim, missing: opts.mailTo === undefined ? missingOn(p.snapshot.missing, p.form.metrics) : null,
  }]])));
  return {
    ...(Object.keys(drawn).length ? { kept: drawn } : {}),
    deck: { id, name: String(row.name), role, themeId, ...(role === "viewer" ? {} : { fontSet: fontPick, revision: String(row.updated_at) }), footer: (row.footer as string | null) ?? null, description: kept },
    // Drawn in the Font Set picked now: the Themes sent carry its fonts, so screen, print and downloads follow them.
    data: inFontSet(cutTo(full, new Set(describedMetricIds(kept)), themeId, notedOn(slides)), fontPick, full.teamFontSet),
    ...(offered ? { offered } : {}),
    leftOut: missing.length,
    ...(withheld ? { keptFromRecipient: withheld } : {}),
    offeredGone: missing.filter((s) => s.metrics.some((m) => off?.gone.has(m))).length,
    // Over the cap of 20 distinct Offered Metrics every slide that lists one is left out whole (all go dark, with this count), as one gone is.
    tooMany: missing.filter((s) => !s.metrics.some((m) => off?.gone.has(m)) && s.metrics.some((m) => off?.tiles[m]?.state === "too_many")).length,
    // A file never names the Workspace an offered number comes from (owner decision 2026-12-10): empty for a file read, whoever draws it.
    offeredBy: opts.forFile === true ? {} : Object.fromEntries(slides.flatMap((s) => {
      const names = [...new Set(s.metrics.flatMap((m) => { const t = off?.tiles[m]; return t?.state === "available" ? [t.metric.source_workspace_name] : []; }))];
      return names.length ? [[s.id, names.join(", ")]] : [];
    })),
  };
}

/** The Metrics a Share of a made deck would open, for the owner's Share panel: read from the deck as stored, never from
 * what `readDeck` sends, which has no slide with a Metric the owner no longer sees. Only the owner is answered, and no
 * id of a Metric they do not see leaves here (rule 3); sharing such a deck is refused anyway (sharing.ts). */
export async function deckMetricsToShare(actor: Actor, id: number): Promise<number[]> {
  if (!Number.isSafeInteger(id)) throw new Forbidden();
  const { data: row } = await db().from("decks").select("owner_id, document, made").eq("id", id).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!row || row.owner_id !== actor.personId) throw new Forbidden();
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, await getMetrics(actor.workspaceId));
  return deckMetricIds(row.document, row.made).filter((m) => seen.has(m));
}

/** A deck made with the old editor as one person reads it: its name and the typed words of the slides they may have. */
export type OldDeck = { name: string; role: DeckAccess["role"]; slides: OldDeckSlide[]; left: number };

/** An older deck for someone who opens it. Only the words leave: never the stored document, and no Metric id. A slide
 * naming a Metric this person does not see is left out whole, and one that keeps a Snapshot's numbers goes only to the
 * owner and Editors, who could write on it. A made deck, or no role on it, is refused. */
export async function readOldDeck(actor: Actor, id: number): Promise<OldDeck> {
  if (!Number.isSafeInteger(id)) throw new Forbidden();
  const role = await roleOn(actor, id);
  if (!role) throw new Forbidden();
  const { data: row, error } = await db().from("decks").select("name, document, made").eq("id", id).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (error) throw new Error(UNREAD);
  if (!row || describedDeck(row.document, row.made) !== undefined) throw new Forbidden();
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, await getMetrics(actor.workspaceId));
  const { document, left } = oldSlidesFor(row.document as unknown, (m) => seen.has(m), role !== "viewer");
  return { name: String(row.name), role, slides: oldDeckWords(withoutKeptInDocument(document)), left };
}

/** What a deck's card on the Decks page draws its small picture from: the deck's name and footer, a description that holds
 * the cover slide alone, and the Theme it is drawn in, in the deck's Font Set. */
export type DeckCover = { name: string; footer: string | null; description: DeckDescription; theme: Pick<Theme, "tokens" | "slides"> };

/** The cover of every made deck the actor may open, by deck id, for the small pictures on the Decks page: three queries
 * for all of them, never a deck at a time. Visibility: only a deck the actor has a role on, and only its first slide
 * that is shown, and only when that is a cover that lists no Metric, so no number, Metric name or other slide's headline
 * (the cover's agenda is made from those) goes with it. A deck without such a cover, or an old deck, has no entry. */
export async function deckCovers(actor: Actor): Promise<Record<number, DeckCover>> {
  const ids = (await visibleDecks(actor.workspaceId, actor.personId)).map((d) => d.id);
  if (!ids.length) return {};
  const [{ data: rows }, { data: themes }, { data: space }] = await Promise.all([
    db().from("decks").select("id, name, theme_id, font_set, footer, document, made").eq("workspace_id", actor.workspaceId).in("id", ids),
    db().from("themes").select("id, owner_id, name, tokens, slides, is_default, updated_at").eq("workspace_id", actor.workspaceId).order("id"),
    db().from("workspaces").select("font_set").eq("id", actor.workspaceId).maybeSingle(),
  ]);
  const all = (themes ?? []) as Theme[];
  const covers: Record<number, DeckCover> = {};
  for (const row of rows ?? []) {
    const description = describedDeck(row.document, row.made);
    const first = description?.slides.find((s) => !s.hidden);
    const theme = themeFor(all, (row.theme_id as number | null) ?? null);
    if (!description || !first || first.type !== "cover" || first.metrics.length || !theme) continue;
    covers[row.id as number] = {
      name: String(row.name),
      footer: (row.footer as string | null) ?? null,
      description: { ...description, slides: [first] },
      theme: { tokens: withFontSet(theme.tokens, row.font_set as string | null, fontSet(space?.font_set)?.key), slides: theme.slides },
    };
  }
  return covers;
}
