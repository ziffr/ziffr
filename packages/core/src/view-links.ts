// View Links (GLOSSARY: View Link): what someone outside the team gets to see. Only the one dashboard or deck, only
// the Metrics it shows, people's names without their contact details, and nothing to act on. Made, listed and
// revoked by the owner of the dashboard or deck.
import { withSlideNotes } from "./deck-read";
import { captureNotes, goalsStillNoted, notesForLink, notesForReader, notesInSeries } from "./kept-notes";
import { lockedKitThings } from "./kit-lock";
import { holdsBack } from "./held-sending";
import { scrubErasedGoalWords } from "./goal-words-scrub";
import { oldSlidesFor } from "./old-deck";
import { hashToken } from "./link-token";
import { readsAllRatings, settingsWithoutNamers, withoutAllRatingShapes, withoutNamerShapes } from "./rating-widget-guard";
import { namesPeople } from "./rating-widget-kinds";
import { readsAllSeen } from "./what-changed-rank";
import { isTagWidget } from "./tag-widgets";
import { withoutNestedTagSources } from "./tag-source";
import { tagWidgetCount } from "./tag-lists";
import { randomBytes } from "node:crypto";
import { db } from "./db";
import { assertOutsidersMayReceive } from "./derived-offered";
import { assertNotMadeUp } from "./made-up-person";
import { openOne, openRows, reserveIds } from "./sealed-columns";
import { mapViewWords, openFrozenData, opening, openObject, sealFrozenData, sealing, sealObject } from "./sealed-words";
import { inFontSet } from "./font-sets";
import { workspaceCipher } from "./workspace-keys";
import { assertCan, Forbidden, Refused, type Actor } from "./actor";
import { getCanvasData } from "./access";
import { withWorkspaceDay } from "./workspace-clock";
import { closedForOutsiders, hiddenFromOutsiders } from "./derived-offered";
import { DELETED_MARK, deletedAmong, stillExisting } from "./deleted-metrics";
import { assertSeesMetrics } from "./sharing";
import { deckMetricIds } from "./visibility";
import { describedDeck, describedMetricIds, isDescribed } from "./deck-form";
import type { DeckDescription, SlideDescription } from "@ziffr/pack/deck-description";
import { widgetMetricIds } from "./widget-metrics";
import { audit } from "./audit-log";
import { mentionsPerson, nameHider } from "./hide-names";
import { peopleToHide } from "./submissions";
import { recordView } from "./usage";
import { stripOutsideContent, widgetWithoutOutside } from "./deck-content";
import { forReader, snapshotForLink, type SnapshotWords } from "./snapshots";
import { dataAsOfEach, withoutNoteId } from "./snapshot-periods";
import { withoutKeptNumbers } from "./snapshot-parts";
import { textBoxMetricIds, textList, textMetricIds } from "./slide-text";
import { yearStartOf } from "./fiscal-year";
import { keptUnit } from "./units";
import { keptMethod } from "./attainment-method";
import { normalizeMetric } from "./metric-row";
import { numberStyleOf } from "./workspace-settings";
import { effectiveLimit } from "./limits";
import { trialEnded, trialLastDay, trialLimitMessage } from "./trials";
import type { CanvasData, Widget } from "./types";
import { gateTotals, type Allowed, type KeptData } from "./total-views";
import { seenList } from "./total-lists";
import { allowedNow, restsNow } from "./total-parts";
import { restsOnTotal } from "./totals";
import { withoutUnseenInputs } from "./formula";
import { assertMayLeave } from "./practice";
import { track } from "./analytics";
import { frozenOffered, offeredDeckForLink, offeredForLink, offeredPlacedCount } from "./offered-beyond";
import { keptBeyond } from "./offered-copies";
import { forOutsiders, insideOnly } from "./outsider-cut";
import { isSection, sectionPicks, widgetForReader, withoutCutSectionWords } from "./section-rules";
import { isSectionSlide, sectionOptions, slidesFor } from "./deck-sections";

/** How long a View Link may live at most, in days: the ceiling; a Workspace may set a shorter life (limits.ts). */
export const MAX_DAYS = 90;

/** What a View Link page shows. */
export type ViewPayload = {
  type: "dashboard" | "deck";
  id: number;
  name: string;
  themeId: number | null;
  data: CanvasData;
  widgets?: Widget[];
  document?: unknown;
  footer?: string | null;
  /** A dashboard's introduction (spec 0013), shown above its widgets; empty when it has none. */
  intro?: string;
  /** Frozen links made while stories were their own thing (spec 0010) keep the introduction here. */
  story?: { intro: string };
  /** Set when the link shows a Snapshot (spec 0013): which period, and when it was taken. */
  snapshot?: { label: string; takenAt: string; interim?: boolean };
  asOf: string;
  /** The Workspace's name, for the frame of the page a View Link opens on (ticket #542); set only by openViewLink. */
  workspaceName?: string;
  /** The Workspace, for the address of its logo (brand-logo.ts); set only by openViewLink, and never sent to a browser. */
  workspaceId?: string;
};

/** The data a frozen link keeps: with what its Totals rested on and, for a made deck, the deck's description. Neither
 * goes out as part of the data. */
type LinkData = KeptData & { document?: unknown };

const pick = <T extends Record<string, unknown>>(o: T, keep: Set<number>) => Object.fromEntries(Object.entries(o).filter(([k]) => keep.has(Number(k)))) as T;
const table = (type: "dashboard" | "deck") => (type === "deck" ? "decks" : "dashboards");

/** A Metric as it may leave the Workspace: without the words that are for people inside it (its description and, spec
 * 0060, its Calculation Note). Both are left empty, which a {calculation note} Placeholder fills in as nothing. */

/** The people a shown view refers to, as the page may draw them: only the owners of the shown Metrics (the one place a
 * view names a person), by id, name and colour. No role, no contact details, and no one else of the Workspace, Guests
 * and Contacts included (rule 3; ticket #902). Also cuts down frozen copies and Snapshots made with the whole list. */
function peopleShown(people: CanvasData["people"], metrics: { owner_id: string }[]): CanvasData["people"] {
  const owners = new Set(metrics.map((m) => m.owner_id));
  return people.filter((p) => owners.has(p.id)).map((p) => ({ id: p.id, name: p.name, role: "", color: p.color, slack_handle: "", email: "", phone: null }));
}

/** What may go out with a View Link or a Snapshot (spec 0013) of what one person sees: only these Metrics and their
 * own series, people's names without contact details, the theme in use and the default, and nothing to act on. */
export function shownData(full: CanvasData, ids: Set<number>, themeId: number | null, totals?: Allowed): CanvasData {
  // A description and a Calculation Note are for people inside the Workspace, so neither goes out with a view (rule 3).
  const metrics = full.metrics.filter((m) => ids.has(m.id)).map(insideOnly);
  // Only the shown Metrics' own series: a derived Metric's inputs stay out (its comparisons then do not show).
  const slugs = new Set(metrics.map((m) => m.slug));
  // A number that rests on a Total goes out only for the periods `totals` gives: left out, none does (spec 0058).
  const numbers = gateTotals({
    // Nor does its formula name a Metric that is not shown.
    metrics: withoutUnseenInputs(metrics, slugs),
    series: Object.fromEntries(Object.entries(full.series).filter(([slug]) => slugs.has(slug))),
    targets: pick(full.targets, ids),
    pending: pick(full.pending, ids),
  }, totals);
  return {
    viewer: "",
    metrics: numbers.metrics,
    series: numbers.series,
    people: peopleShown(full.people, metrics),
    openActions: {},
    ...(full.notSetUp ? { notSetUp: full.notSetUp } : {}),
    submitters: {},
    targets: numbers.targets,
    projections: pick(full.projections, ids),
    // Only the shown Metrics' Condensed Values, like their series.
    condensed: pick(full.condensed ?? {}, ids),
    // Only the shown Goal tiles' note extracts: a first sentence of a note, no author (rule 3).
    ...(full.goals ? { goals: pick(full.goals, ids) } : {}),
    // Only the shown Metrics' kept notes; who reads which is decided by whoever put them there (kept-notes.ts).
    ...(full.notes ? { notes: pick(full.notes, ids) } : {}),
    breakdowns: pick(full.breakdowns, ids),
    templates: [],
    // A Theme goes out as it looks, without the id of the person who made it (rule 3).
    themes: full.themes.filter((t) => t.id === themeId || t.is_default).map((t) => ({ ...t, owner_id: "" })),
    canEditThemes: false,
    groups: [],
    pending: numbers.pending,
    // Only the shown Metrics', like `pending`.
    ...(full.soFar ? { soFar: pick(full.soFar, ids) } : {}),
    // No early number of anything that rests on a Total: `totals` judges the periods of the series, not this one (spec 0058).
    ...(full.provisional ? { provisional: pick(full.provisional, new Set([...ids].filter((id) => !full.metrics.some((m) => m.id === id && restsOnTotal(m))))) } : {}),
    locked: pick(full.locked, ids),
    yearStart: full.yearStart,
    numberStyle: full.numberStyle,
    attainmentMethod: full.attainmentMethod,
    ...(full.today ? { today: full.today } : {}),
    // Only the shown Metrics: that another one is late says that it exists (GLOSSARY: Section).
    ...(full.late ? { late: full.late.filter((id) => ids.has(id)) } : {}),
    // What the plan includes (the same for everyone): so a paid question is not worked out again on a link after a lapse (spec 0116).
    ...(full.plan ? { plan: full.plan } : {}),
  };
}

/** The data of a deck's link with the lists of the Totals it shows, each cut to the Metrics it shows too. */
function withLists(cut: CanvasData, lists: CanvasData["totalLists"], ids: ReadonlySet<number>): CanvasData {
  const slugs = new Map(cut.metrics.map((m) => [m.id, m.slug]));
  const periodsOf = (id: number) => (cut.series[slugs.get(id) ?? ""] ?? []).map((p) => p.period);
  const shown = Object.entries(lists ?? {}).filter(([id]) => ids.has(Number(id)));
  return shown.length ? { ...cut, totalLists: Object.fromEntries(shown.map(([id, list]) => [id, seenList(list, (m) => ids.has(m), periodsOf)])) } : cut;
}

/** Everything a View Link page needs, built as its owner sees it inside their workspace and cut down to the one
 * object. For a live link, only the Metrics agreed to when it was made. */
export async function buildView(type: "dashboard" | "deck", id: number, allowed?: number[], allowedWidgets?: number[] | null, allowedShapes?: string[] | null): Promise<ViewPayload | null> {
  const { data: stored } = await db().from(table(type)).select("*").eq("id", id).maybeSingle();
  // A dashboard's introduction is sealed with the Workspace Key (spec 0028).
  const obj = type === "dashboard" ? await openOne("dashboards", String(stored?.workspace_id), stored) : stored;
  if (!obj) return null;
  const ws = obj.workspace_id as string;
  // A deck Ziffr makes is cut by its slides (spec 0069); a described form no reader knows goes out through no link.
  if (type === "deck" && isDescribed(obj.document)) return madeDeckView(obj as DeckRow, allowed, allowedShapes);
  // A link shows no Snapshot Part and nothing of a slide that keeps numbers (spec 0061): who sees those is decided
  // per person, and someone with a link is nobody Ziffr knows. They are left out before anything else is read.
  // Of a deck made with the old editor a link lists only typed words (old-deck.ts), and a slide that keeps numbers goes
  // out with none of them.
  let slides = type === "deck" ? withoutAllRatingShapes(withoutNamerShapes(withoutKeptNumbers(oldSlidesFor(obj.document as unknown, () => true, false).document).document)) : undefined;
  let widgets: Widget[] | undefined;
  // Everything placed, before any cut: what a Section is judged against.
  let placed: Widget[] = [];
  let metricIds: number[];
  if (type === "dashboard") {
    const { data } = await db().from("widgets").select("*").eq("dashboard_id", id).eq("workspace_id", ws).order("y").order("x");
    // Nothing in a free layout may load from another site when shown through the link (spec 0009).
    // The Check-in status names people (who is late): never in a link, also with a chosen list (spec 0124). It is cut
    // out before any Metric is collected, so nothing only it showed (series, goals, Offers) goes out either.
    placed = (await openRows("widgets", ws, data)) as Widget[];
    widgets = placed.filter((w) => !namesPeople(w.template)).map((w) => widgetWithoutOutside({ ...w, settings: settingsWithoutNamers(w.settings) }));
    metricIds = [...new Set(widgets.flatMap((w) => widgetMetricIds(w.metric_ids, w.settings)))];
  // A made deck went another way (above): these are slides of the old editor.
  } else metricIds = deckMetricIds(slides, false);
  // Only the series this link can show are read; it filters them further below.
  const full = await withWorkspaceDay(ws, await getCanvasData(ws, obj.owner_id, { seriesOf: metricIds, keepNoteId: true }));
  // Only Metrics the owner sees and, for a live link, agreed to when making it; added ones stay out.
  // A calculated Metric over offered numbers that lack Beyond members never goes out through a link (spec 0104 ticket 5).
  // While a link is being made (`allowed` unset) the Metric stays in, so the check at creation refuses it with its reason.
  const closed = allowed ? await hiddenFromOutsiders(ws, full.metrics) : new Set<number>();
  // A Hierarchy cell never leaves the Workspace by a link (spec 0131).
  for (const m of full.metrics) if (m.hierarchy_item_id) closed.add(m.id);
  const ids = new Set(metricIds.filter((m) => full.metrics.some((x) => x.id === m) && !closed.has(m) && (!allowed || allowed.includes(m))));
  // A slide naming a Metric the link does not show is left out whole, before anything on it is cut away: its typed
  // words are written around that number.
  if (type === "deck") slides = oldSlidesFor(slides, (m) => ids.has(m), false).document;
  // A Metric another Workspace offers goes out only while its Offer's beyond-members switch is on (spec 0088 D1, D6): read as `beyond`,
  // as this link's owner, in its own block. A live link keeps to the list it was made with; the rest stays out whole.
  const offered = type === "dashboard" ? await offeredForLink(ws, obj.owner_id, metricIds, allowed) : undefined;
  // Only widgets the link was made with, and only those whose every Metric is shown: titles and settings (story
  // panels, free layouts) can name a Metric, so a widget that draws any left-out Metric stays out whole. Each widget
  // goes out with the fields drawing needs, nothing else.
  if (widgets) {
    widgets = widgets
      .filter((w) => !allowedWidgets || allowedWidgets.includes(w.id))
      // A widget of "all Metrics tagged X" is never shown to someone outside: a link shows a list its maker chose (spec 0038).
      .filter((w) => !isTagWidget(w))
      // Likewise "all Ratings I may see": the link carries only the Ratings it was made with, so the count would be partial (spec 0124).
      .filter((w) => !readsAllRatings(w.template, w.settings) && !readsAllSeen(w.template, w.settings))
      .flatMap((w) => widgetForReader(w, (m) => ids.has(m) || offered?.[m] !== undefined) ?? [])
      .map((w) => ({ id: w.id, template: w.template, metric_ids: w.metric_ids, settings: w.settings, title: w.title, x: w.x, y: w.y, w: w.w, h: w.h }) as Widget);
    widgets = withoutCutSectionWords(placed, widgets);
  }
  // The deck as this link shows it: only the records it had when the link was made, nothing from other sites.
  const document = type === "deck" ? deckForLink(withoutNestedTagSources(stripOutsideContent(slides)), ids, allowedShapes ?? null) : undefined;
  // A Total's periods go to someone outside only while it is open, or where the link shows every Metric counted.
  const totals = await allowedNow(ws, await restsNow(ws, full), (m) => ids.has(m));
  // A deck made from a Snapshot draws its Metrics as of the period's end: then only that much goes out (spec 0013).
  // Read from the deck this link shows, so a widget added since cannot make a Metric go out whole again.
  const cut = shownData(full, ids, obj.theme_id ?? null, totals);
  // A deck's gap table of a Total draws rows only of the Metrics the link shows anyway.
  const shownNow = type === "deck" ? dataAsOfEach(withLists(cut, full.totalLists, ids), deckAsOf(document)) : cut;
  // It goes out in the fonts picked now, and no pick is named; a frozen link keeps them with its colours.
  const data = inFontSet(shownNow, obj.font_set, full.teamFontSet);
  return { type, id, name: obj.name, themeId: obj.theme_id ?? null, data: offered ? { ...data, offered } : data, widgets, document, footer: type === "deck" ? obj.footer : undefined, intro: type === "dashboard" ? String(obj.intro ?? "") : undefined, asOf: new Date().toISOString() };
}

/** What a made deck's link reads of the deck's row. */
type DeckRow = { id: number; workspace_id: string; owner_id: string; name: string; theme_id: number | null; font_set: string | null; footer: string | null; document: unknown; made: unknown };

/** A deck Ziffr makes, as a View Link shows it (spec 0069; GLOSSARY: Slide, View Link). A slide goes out whole or not
 * at all: not hidden, there when the link was made, and every Metric it lists seen by the deck's owner now and agreed
 * to when the link was made. Of any other slide nothing leaves, its headline and answers included (rule 3). Null when
 * the deck cannot be read as a made deck (also while made decks are switched off), and for a link that kept no list of
 * slides. `allowed` and `allowedSlides` are left out only while a link is being made. */
async function madeDeckView(obj: DeckRow, allowed?: number[], allowedSlides?: string[] | null): Promise<ViewPayload | null> {
  const description = describedDeck(obj.document, obj.made);
  if (!description || allowedSlides === null) return null;
  const ws = obj.workspace_id;
  // A Snapshot Part never goes out through a link: someone with one sees no Snapshot's numbers (spec 0061). It lists no
  // Metric, so the rule below would let it pass: it is left out by name here.
  const asked = description.slides.filter((s) => s.type !== "snapshot" && !s.hidden && (!allowedSlides || allowedSlides.includes(s.id)));
  const full = await withWorkspaceDay(ws, await getCanvasData(ws, obj.owner_id, { seriesOf: [...new Set(asked.flatMap((s) => s.metrics))], keepNoteId: true }));
  // While a link is being made (`allowed` unset) the Metric stays in, so the check at creation refuses it with its reason.
  const closed = allowed ? await hiddenFromOutsiders(ws, full.metrics) : new Set<number>();
  // A Hierarchy cell never leaves the Workspace by a link (spec 0131).
  for (const m of full.metrics) if (m.hierarchy_item_id) closed.add(m.id);
  const seen = new Set(full.metrics.map((m) => m.id).filter((m) => !closed.has(m) && (!allowed || allowed.includes(m))));
  // Offered Metrics a slide lists: only while the Offer's beyond-members switch is on (spec 0088 D1), as `beyond`, and only those the link was made with.
  const off = await offeredDeckForLink(ws, obj.owner_id, new Set(asked.flatMap((s) => s.metrics).filter((m) => !allowed || allowed.includes(m))));
  const offeredNow = new Set((off?.metrics ?? []).map((m) => m.id));
  // A Section goes out cut to the cards whose every Metric may go; a link shows no Snapshot, so its Summary counts none.
  const slides = slidesFor(asked, (m) => seen.has(m) || offeredNow.has(m));
  if (!slides.length) return null;
  // Only the Metrics of the slides that go out, not every one the link was made with.
  const ids = new Set(slides.flatMap((s) => s.metrics));
  const totals = await allowedNow(ws, await restsNow(ws, full), (m) => ids.has(m));
  // Notes of the table slides that show them, as the deck's owner reads them; sent only with "Show notes" (`viewForLink`).
  await withSlideNotes({ personId: obj.owner_id, workspaceId: ws } as Actor, slides, full);
  const drawn = withLists(shownData(full, ids, obj.theme_id ?? null, totals), full.totalLists, ids);
  // The offered Metrics the slides draw like any Metric (their own slug, so none mixes with the Workspace's), no description for outsiders.
  const used = (off?.metrics ?? []).filter((m) => ids.has(m.id));
  const withOffered = used.length && off ? {
    ...drawn, metrics: [...drawn.metrics, ...used.map((m) => insideOnly(m))],
    series: { ...drawn.series, ...Object.fromEntries(used.map((m) => [m.slug, off.series[m.slug] ?? []])) },
    breakdowns: { ...drawn.breakdowns, ...Object.fromEntries(used.map((m) => [m.id, off.breakdowns[m.id] ?? {}])) },
  } : drawn;
  const data = inFontSet(withOffered, obj.font_set, full.teamFontSet);
  // The tiles go along (as for a dashboard) so a frozen copy can judge each again when it is opened.
  const tiles = Object.fromEntries(Object.entries(off?.tiles ?? {}).filter(([id, t]) => t.state === "available" && ids.has(Number(id))).map(([id, t]) => [id, forOutsiders(t)]));
  return { type: "deck", id: obj.id, name: obj.name, themeId: obj.theme_id ?? null, data: Object.keys(tiles).length ? { ...data, offered: tiles } : data, document: { ...description, slides }, footer: obj.footer, asOf: new Date().toISOString() };
}

/** A deck's slides as a View Link may show them: only the records the deck had when the link was made (for a live
 * link: shapes, pages, assets, bindings alike), and no widget or text box that names a left-out Metric. Exported for its
 * test. */
export function deckForLink(document: unknown, shown: Set<number>, records: string[] | null): unknown {
  type Rec = { type?: string; typeName?: string; props?: { metricIds?: unknown; settings?: unknown }; meta?: Record<string, unknown>; fromId?: string; toId?: string };
  const doc = document as { store?: Record<string, Rec> } | null;
  // A deck nobody opened yet holds its template and the ids that fill it, which a link does not carry.
  if (!doc?.store) return (doc as { importSeed?: unknown } | null)?.importSeed ? null : document;
  const gone = new Set<string>();
  // A shape that reads "all Ratings I may see" (also in a nested free layout) would show only the link's partial list: it stays out.
  const whole = withoutAllRatingShapes(doc);
  const keep = Object.entries(whole.store!).filter(([key, r]) => {
    if (records && !records.includes(key)) return false;
    // Belt and braces: a Check-in status shape never goes out (it was cut from the slides already).
    if (r?.type === "ziffr-widget" && namesPeople(String((r.props as { template?: unknown } | undefined)?.template))) return false;
    let ids: number[];
    if (r?.type === "ziffr-widget") ids = deckMetricIds({ store: { x: r } }, false).concat(Array.isArray(r.props?.metricIds) ? (r.props!.metricIds as unknown[]).map(Number) : []);
    // A text box stays out whole, as a widget does: its words are written around the values.
    else ids = r ? textMetricIds(r) : [];
    const stays = ids.every((m) => shown.has(m));
    if (!stays) gone.add(key);
    return stays;
  }).filter(([, r]) => r?.typeName !== "binding" || !(gone.has(String(r.fromId)) || gone.has(String(r.toId))));
  // A box's list may still hold a Metric no word asks for: the link carries no id of one it does not show.
  const sent = keep.map(([key, r]) => {
    const list = r ? textList(r) : undefined;
    return [key, Array.isArray(list) ? { ...r, meta: { ...r.meta, metrics: list.map((id) => (shown.has(id as number) ? id : 0)) } } : r];
  });
  return { ...doc, store: Object.fromEntries(sent) };
}

/** For each Metric of a deck that every widget drawing it draws as of a day (`asOf`), the latest such day. A Metric
 * drawn anywhere without one, in a text box or inside a free layout, is left out: it is sent whole, as before. */
export function deckAsOf(document: unknown): Map<number, string> {
  const store = (document as { store?: Record<string, { type?: string; props?: { metricIds?: unknown; settings?: unknown } }> } | null)?.store ?? {};
  const ends = new Map<number, string>();
  // A text box has no day of its own: its words read the latest values.
  const whole = new Set<number>(textBoxMetricIds(document));
  for (const r of Object.values(store)) {
    if (r?.type !== "ziffr-widget") continue;
    let settings: Record<string, unknown> = {};
    try { settings = (typeof r.props?.settings === "string" ? JSON.parse(r.props.settings) : r.props?.settings ?? {}) as Record<string, unknown>; } catch { settings = {}; }
    const ids = widgetMetricIds(Array.isArray(r.props?.metricIds) ? (r.props!.metricIds as unknown[]).map(Number) : [], settings);
    const asOf = typeof settings.asOf === "string" && /^\d{4}-\d{2}-\d{2}$/.test(settings.asOf) && !(settings.canvas as { document?: unknown } | null)?.document ? settings.asOf : null;
    for (const id of ids) {
      if (!asOf) whole.add(id);
      else if (!ends.has(id) || ends.get(id)! < asOf) ends.set(id, asOf);
    }
  }
  for (const id of whole) ends.delete(id);
  return ends;
}

/** Every string of a value through `change`. */
function mapStrings(value: unknown, change: (text: string) => string): unknown {
  if (typeof value === "string") return change(value);
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, change));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, change)]));
  return value;
}

/** The options of a slide that are free text on one line, whatever its type; the rest are choices of the format. */
const TEXT_OPTIONS = ["name", "rest", "ask", "left", "right", "next"];

/** A slide with every free text of it through `change`: headline, short name, answers, the text options, a Section's own line and the titles of its cards. */
function typedOnSlide(s: SlideDescription, change: (text: string) => string): SlideDescription {
  const options = Object.fromEntries(Object.entries(s.options).map(([k, v]) => [k, typeof v === "string" && TEXT_OPTIONS.includes(k) ? change(v) : v]));
  if (isSectionSlide(s)) {
    const { line, cards } = sectionOptions(s);
    if (line?.words !== undefined) options.line = { ...line, words: change(line.words) };
    if (cards) options.cards = cards.map((c) => (c.title === undefined ? c : { ...c, title: change(c.title) }));
  }
  return {
    ...s, options, headline: s.headline === null ? null : change(s.headline),
    ...(s.kicker === undefined ? {} : { kicker: change(s.kicker) }), ...(s.says === undefined ? {} : { says: change(s.says) }),
    answers: s.answers.map((a) => ({ ...a, question: change(a.question), text: change(a.text) })),
  } as SlideDescription;
}

/** A made deck's description with every word somebody typed through `change`: the cover's topic and subtitle and what stands on each slide. */
const typedWords = (d: DeckDescription, change: (text: string) => string): DeckDescription => ({
  ...d,
  ...(d.topic === undefined ? {} : { topic: change(d.topic) }), ...(d.subtitle === undefined ? {} : { subtitle: change(d.subtitle) }),
  slides: d.slides.map((s) => typedOnSlide(s, change)),
});

/** The one rule for people's names on a View Link (ticket #590; GLOSSARY: View Link, Guest): someone with the link is
 * signed out and is no one the Workspace knows, so unless the link's maker ticked "Show names" the page carries no
 * person at all: no list of people, no Metric owner, and in every word of it (dashboard, widgets, slides, Snapshot
 * words) the names, first names, emails and handles of the Workspace's people, and of those a frozen copy kept,
 * read "Someone" (hide-names.ts, as for a Guest). Rule 3: what is not sent cannot leak, so the people are dropped
 * rather than hidden by the page (contact details are loaded only to find them in words, never sent). With names on, the list is what shownData keeps: names and colours, no contact details. */
export async function viewForLink(kept: ViewPayload, workspaceId: string, showNames: boolean, showNotes = false): Promise<ViewPayload> {
  // Served through the same cut as made, as for people below: a frozen copy's formulas name only Metrics it shows.
  const metricsShown = withoutUnseenInputs(kept.data.metrics, new Set(kept.data.metrics.map((m) => m.slug)));
  // The id of the note a Goal tile's words come from is for erasing it for good, never for a reader of a link.
  // With "Show notes" off, a Goal tile's note line is a note like any other and is not sent either (specs 0064 and 0122).
  const goals = kept.data.goals ? Object.fromEntries(Object.entries(kept.data.goals).map(([id, g]) => [id, showNotes ? withoutNoteId(g) : { ...withoutNoteId(g), note: null }])) : undefined;
  const view = { ...kept, data: { ...kept.data, metrics: metricsShown, ...(goals ? { goals } : {}) } };
  // Notes go out only with "Show notes" ticked for this link (spec 0064): otherwise not one word of them is sent.
  const notes = view.data.notes;
  delete view.data.notes;
  if (showNotes && notes) view.data.notes = notesForLink(notesInSeries(notes, view.data), showNames);
  // A Theme is drawn by its looks: never the id of whoever made it, also in a frozen copy made before that was left out.
  const themes = view.data.themes.map((t) => ({ ...t, owner_id: "" }));
  // Served through the same cut as made: frozen copies and Snapshots kept the whole list before (ticket #902).
  if (showNames) return { ...view, data: { ...view.data, themes, people: peopleShown(view.data.people, view.data.metrics) } };
  const people = [...(await peopleToHide(workspaceId)), ...view.data.people];
  const hide = nameHider(people);
  const mentions = mentionsPerson(people);
  // A made deck's description is keys and choices, which stay as they are, and words somebody typed, which are read.
  const made = view.type === "deck" && isDescribed(view.document) ? (view.document as DeckDescription) : null;
  const words = mapStrings({ ...view, document: made ? undefined : view.document, data: { ...view.data, people: [], series: {}, themes } }, hide) as ViewPayload;
  // A slug and a formula are not words but keys: kept as they are so the series still match, unless one names a person
  // (anywhere, in any case), then it becomes an opaque key and its series follow. Matched by Metric id, not by place.
  const original = new Map(view.data.metrics.map((m) => [m.id, m]));
  const series: ViewPayload["data"]["series"] = {};
  const metrics = words.data.metrics.map((m) => {
    const o = original.get(m.id)!;
    const slug = mentions(o.slug) ? `metric-${m.id}` : o.slug;
    if (view.data.series[o.slug]) series[slug] = view.data.series[o.slug];
    // A made deck still says the Metric is calculated, which its About slide reads off the formula.
    return { ...m, slug, formula: o.formula && mentions(o.formula) ? (made ? "{-}" : null) : o.formula, owner_id: "" };
  });
  return { ...words, ...(made ? { document: typedWords(made, hide) } : {}), data: { ...words.data, people: [], series, metrics }, workspaceName: view.workspaceName };
}

/** A link's content for whoever opens it, or null when it does not exist, was revoked or has expired. With
 * `count`, a link that works also adds to its dashboard's or deck's View Count (spec 0031): once, a number and no
 * visitor, in the background, never delayed or stopped by it. The page passes false for a prefetch or a HEAD. */
export async function openViewLink(token: string, opts: { count?: boolean } = {}): Promise<ViewPayload | null> {
  const view = await openLinkContent(token, opts);
  if (!view) return null;
  // The page's frame says whose numbers these are: the Workspace's name, and (in the Themes it already carries) its
  // logo and colours. Nothing else about the Workspace leaves with it (AGENTS.md rule 3).
  const { data: link } = await db().from("view_links").select("workspace_id, show_names, show_notes, workspaces(name)").eq("token_hash", hashToken(token)).maybeSingle();
  if (!link) return null;
  const named = await viewForLink(view, String(link.workspace_id), Boolean(link.show_names), Boolean(link.show_notes));
  return { ...named, workspaceName: (link.workspaces as unknown as { name: string } | null)?.name ?? undefined, workspaceId: link.workspace_id as string };
}

async function openLinkContent(token: string, opts: { count?: boolean }): Promise<ViewPayload | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(String(token))) return null;
  const { data: link } = await db().from("view_links").select("*").eq("token_hash", hashToken(token)).maybeSingle();
  if (!link || link.revoked_at || link.expires_at < new Date().toISOString().slice(0, 10)) return null;
  // A link of a trial that has ended shows nothing, though its last day may run to midnight (never outlives the trial).
  if (await trialEnded(String(link.workspace_id))) return null;
  // A Workspace that holds what goes out serves no View Link, whenever it was made (spec 0136).
  if (await holdsBack(String(link.workspace_id), "view_link")) return null;
  // A locked Starter Kit's Dashboards and Decks are closed to View Links too.
  // A locked kit's dashboard or deck shows nothing through a link; a Snapshot's link points at its dashboard.
  if ((await lockedKitThings(String(link.workspace_id)))[link.object_type === "deck" ? "deck" : "dashboard"].has(Number(link.object_id))) return null;
  // A Snapshot's link counts for its dashboard (object_id); recordView ignores an id that is gone.
  if (opts.count && (link.object_type === "dashboard" || link.object_type === "deck")) {
    void recordView({ workspaceId: String(link.workspace_id) }, { kind: link.object_type, id: Number(link.object_id) }, "link");
  }
  if (link.frozen) {
    // A frozen link keeps its values; its quarters follow the workspace's year start as everywhere else (spec 0017).
    const cipher = await workspaceCipher(String(link.workspace_id));
    // The data is opened first (it is sealed as a whole), then the words in it; data that does not open ends the link.
    const sealedData = openFrozenData(cipher, "view_links", link.id, link.frozen as ViewPayload);
    if (!sealedData) return null;
    const frozen = mapViewWords(sealedData, opening(cipher, "view_links", link.id));
    // A made deck's description is kept inside the data (sealed with it); a slide editor deck's document beside it. It is
    // checked once opened, as the deck itself is read: not while made decks are switched off, and not in a form this
    // Ziffr does not know (spec 0069).
    const { rests, document: made, ...copy } = frozen.data as LinkData;
    let document = made ?? frozen.document;
    // D6: each offered tile the copy keeps is judged again now. One whose Offer no longer stands with the switch on (switched off,
    // withdrawn, its maker lost the right) turns dark at once: its stored values are dropped, the link stays for its other tiles.
    const offered = await frozenOffered(String(link.workspace_id), String(link.created_by), copy.offered);
    const dark = new Set(Object.entries(offered ?? {}).filter(([, t]) => t.state !== "available").map(([id]) => Number(id)));
    // What a Locked Kit holds is in no copy either, however long ago it was made.
    for (const id of (await lockedKitThings(String(link.workspace_id))).metric) dark.add(id);
    // A calculation over offered numbers the source has not opened beyond members is judged now too, as the Offers stand (spec 0104 decision 4).
    for (const id of await closedForOutsiders(String(link.workspace_id), frozen.data.metrics.map((m) => m.id))) dark.add(id);
    if (dark.size && isDescribed(document)) {
      const d = document as DeckDescription;
      document = { ...d, slides: d.slides.filter((sl) => !sl.metrics.some((m) => dark.has(m))) };
    }
    // An allowlist, not a denylist: every per-Metric map is rebuilt from the Metrics still shown, so nothing of a dark Metric (value,
    // breakdown, target, projection, condensed value, running total, lock) stays by any key.
    const stillShown = frozen.data.metrics.filter((m) => !dark.has(m.id));
    const keepIds = new Set(stillShown.map((m) => m.id));
    const keepSlugs = new Set(stillShown.map((m) => m.slug));
    copy.series = Object.fromEntries(Object.entries(copy.series).filter(([slug]) => keepSlugs.has(slug)));
    copy.targets = pick(copy.targets ?? {}, keepIds);
    copy.pending = pick(copy.pending ?? {}, keepIds);
    copy.projections = pick(copy.projections ?? {}, keepIds);
    copy.breakdowns = pick(copy.breakdowns ?? {}, keepIds);
    copy.locked = pick(copy.locked ?? {}, keepIds);
    if (copy.condensed) copy.condensed = pick(copy.condensed, keepIds);
    if (copy.soFar) copy.soFar = pick(copy.soFar, keepIds);
    delete copy.provisional; // A stored copy never holds one (spec 0149).
    // A note removed or deleted since the link was made is not served: asked again, as the link's maker, each time it is opened.
    const maker = { personId: String(link.created_by), workspaceId: String(link.workspace_id) };
    if (copy.goals) copy.goals = link.show_notes ? await goalsStillNoted(maker, pick(copy.goals, keepIds)) : pick(copy.goals, keepIds); // "off" drops the words in viewForLink
    if (copy.notes) copy.notes = link.show_notes ? await notesForReader(maker, pick(copy.notes, keepIds), { metrics: stillShown, series: copy.series }, { dropRemoved: true }) : undefined;
    copy.offered = offered;
    // A View Link never says a value is late.
    delete copy.late;
    // A Section names no picked Metric the link no longer shows.
    const named = new Set([...keepIds, ...Object.entries(offered ?? {}).filter(([, t]) => t.state === "available").map(([id]) => Number(id))]);
    // A Section with a card that turned dark loses the words typed about the whole of it.
    const lit = (frozen.widgets ?? []).filter((w) => widgetMetricIds(w.metric_ids ?? [], w.settings).every((id) => named.has(id)));
    const unworded = new Map(withoutCutSectionWords(frozen.widgets ?? [], lit).map((w) => [w.id, w]));
    const sectionsCut = frozen.widgets?.map((w) => unworded.get(w.id) ?? w).map((w) => (isSection(w) && w.settings.sectionMetrics ? { ...w, settings: { ...w.settings, sectionMetrics: sectionPicks(w.settings).filter((id) => named.has(id)) } } : w));
    if (link.object_type === "deck" && describedDeck(document, true) === null) return null;
    // A quarter it showed as "to date" stays so: counted as of the day the link was made (spec 0018).
    // Its numbers are written in the workspace's Number Style now, and a Metric kept before units had a side shows
    // the unit its format used to add (spec 0022). Its Attainment keeps the methods it was made with (#130).
    const ws = String(link.workspace_id);
    const [yearStart, numberStyle] = await Promise.all([yearStartOf(ws), numberStyleOf(ws)]);
    // A link made before descriptions were left out of what goes out still holds them: they are not sent (rule 3).
    const metrics = stillShown.map((m) => insideOnly(normalizeMetric(keptUnit(m))));
    // What rests on a Total is judged again by how the Totals stand now, and what it rested on never goes out.
    const shown = new Set(metrics.map((m) => m.id));
    const gated = gateTotals({ metrics, series: copy.series, targets: copy.targets, pending: copy.pending }, await allowedNow(ws, rests, (m) => shown.has(m)));
    return { ...frozen, widgets: sectionsCut, document, data: { ...copy, ...gated, yearStart, numberStyle, attainmentMethod: keptMethod(copy.attainmentMethod), today: copy.today ?? String(link.created_at).slice(0, 10) } };
  }
  // A link to a Snapshot reads it each time, so a deleted Snapshot ends the link; its words are those kept with it.
  if (link.snapshot_id) {
    // The words kept with the link are sealed for it; a link made before they were kept reads the Snapshot's own.
    const kept = link.snapshot_words ? (openObject(await workspaceCipher(String(link.workspace_id)), { table: "view_links", column: "snapshot_words", row: link.id }, link.snapshot_words) as SnapshotWords) : null;
    const s = await snapshotForLink(Number(link.snapshot_id), Number(link.object_id), kept, true);
    const { data: dash } = await db().from("dashboards").select("owner_id, workspace_id").eq("id", link.object_id).maybeSingle();
    if (!s || !dash) return null;
    // As any View Link: only what the dashboard's owner may see now, and only the Metrics agreed when it was made
    // (visibility carries all the way through, #193). A widget drawing any other Metric stays out whole.
    // Never a Metric deleted since, also where the link was made with it: a link shows none (spec 0065).
    // D5, D6: offered numbers the Snapshot kept go out only if its copy was made with the Offer's switch ON (`beyond` on the tile), and
    // only while the Offer still stands with the switch on, read as `beyond` for the link's maker; the stored values, not a fresh read.
    const listed = (link.metric_ids ?? []).map(Number);
    const keptOffered = await keptBeyond(String(dash.workspace_id), String(link.created_by), s.offered);
        // Read now, as every outside read is: a calculated Metric the Offers do not open beyond members is dropped from what the Snapshot shows.
    const closedHere = await closedForOutsiders(String(dash.workspace_id), s.data.metrics.map((m) => m.id));
    const cut = withoutNamers(s.widgets, await stillExisting(String(dash.workspace_id), listed.filter((id: number) => !closedHere.has(id))));
    // Offered numbers too only where a remaining widget still draws them.
    const offeredOut = keptOffered ? Object.fromEntries(Object.entries(keptOffered).filter(([id]) => listed.includes(Number(id)) && cut.drawn.has(Number(id)))) : undefined;
    const seen = await forReader({ personId: dash.owner_id as string, workspaceId: dash.workspace_id as string }, cut.widgets, link.show_notes ? s.data : { ...s.data, notes: undefined }, s.themeId, cut.ids, offeredOut && Object.keys(offeredOut).length ? offeredOut : undefined, false, { dropRemoved: true });
    return snapshotPayload(link.object_id, s, seen);
  }
  const live = await buildView(link.object_type, link.object_id, link.metric_ids ?? [], link.widget_ids ?? null, link.shape_ids ?? null);
  if (!live || !link.show_notes || link.object_type === "deck") return live;
  // A live link's notes are those its owner may read now, as its numbers are.
  const { data: owned } = await db().from(table(link.object_type)).select("owner_id").eq("id", link.object_id).maybeSingle();
  if (!owned) return live;
  const notes = await captureNotes({ personId: String(owned.owner_id), workspaceId: String(link.workspace_id) } as Actor, live.data.metrics, live.data.series);
  return notes ? { ...live, data: { ...live.data, notes } } : live;
}

/** The Check-in status names people, so a Snapshot link leaves it out and keeps only the Metrics the other widgets draw
 * (spec 0124). Unchanged when the Snapshot holds none. */
function withoutNamers(widgets: Widget[], ids: number[]): { widgets: Widget[]; ids: number[]; drawn: Set<number> } {
  // Also the Check-in status shapes inside a free layout a widget holds: its Ratings must not stay in the link's ids either.
  const rest = widgets.filter((w) => !namesPeople(w.template)).map((w) => { const settings = settingsWithoutNamers(w.settings); return settings === w.settings ? w : { ...w, settings }; });
  const drawn = new Set(rest.flatMap((w) => widgetMetricIds(w.metric_ids ?? [], w.settings)));
  return { widgets: rest, ids: ids.filter((id) => drawn.has(id)), drawn };
}

/** What a View Link to a Snapshot shows: its widgets as the reader may see them, with the words kept with it. */
function snapshotPayload(dashboardId: number, s: NonNullable<Awaited<ReturnType<typeof snapshotForLink>>>, seen: Awaited<ReturnType<typeof forReader>>): ViewPayload {
  // A View Link never says a value is late; the Snapshot itself keeps what it counted.
  const data = { ...seen.data };
  delete data.late;
  // The words of a Section that lost a card on the way to the link (withoutNamers, the link's own list) are not sent either.
  return { type: "dashboard", id: dashboardId, name: s.name, themeId: s.themeId, data, widgets: withoutCutSectionWords(s.widgets, seen.widgets).map((w) => ({ id: w.id, template: w.template, metric_ids: w.metric_ids, settings: w.settings, title: w.title, x: w.x, y: w.y, w: w.w, h: w.h }) as Widget), intro: s.intro, snapshot: { label: s.label, takenAt: s.takenAt, interim: s.interim }, asOf: s.takenAt };
}

/** The Totals, and formulas that read one, that a new View Link to this dashboard or deck (or Snapshot) would show
 * with no number, by name, for its owner to know before making it (spec 0058). */
export async function emptyInLink(actor: Actor, type: "dashboard" | "deck", id: number, snapshotId: number | null): Promise<string[]> {
  if (!Number.isInteger(id)) throw new Forbidden();
  await assertOwner(actor, type, id);
  const view = type === "dashboard" && snapshotId !== null ? await previewViewLink(actor, id, snapshotId) : await buildView(type, id);
  if (!view) return [];
  // An offered Metric a made Deck draws sits in `data.metrics` under its source's id: the owner does not "see" it as an own Metric, so it is
  // left out of this check (as `createViewLink` does) and of the list, which names only the Workspace's own Totals.
  const viaOffer = new Set(Object.keys(view.data.offered ?? {}).map(Number));
  const own = view.data.metrics.filter((m) => !viaOffer.has(m.id));
  await assertSeesMetrics(actor, own.map((m) => m.id));
  return own.filter((m) => restsOnTotal(m) && !view.data.series[m.slug]?.length).map((m) => m.name);
}

/** How many Offered Metrics this dashboard or deck holds, for its owner before a link is made (spec 0100 decision 8): a count, so the
 * screen can say the link shows them only where the Offer allows it. Owner only; no name, no value, nothing of the source. */
export async function offeredInLink(actor: Actor, type: "dashboard" | "deck", id: number): Promise<number> {
  if (!Number.isInteger(id)) throw new Forbidden();
  await assertOwner(actor, type, id);
  const ws = actor.workspaceId;
  let ids: number[];
  if (type === "dashboard") {
    const { data } = await db().from("widgets").select("*").eq("dashboard_id", id).eq("workspace_id", ws);
    ids = ((await openRows("widgets", ws, data)) as Widget[]).flatMap((w) => widgetMetricIds(w.metric_ids, w.settings));
  } else {
    const { data } = await db().from("decks").select("document").eq("id", id).eq("workspace_id", ws).maybeSingle();
    ids = isDescribed(data?.document) ? describedMetricIds(data?.document as DeckDescription) : deckMetricIds(data?.document, false);
  }
  return offeredPlacedCount(actor, ids);
}

/** The Metrics of a Snapshot that a View Link to it leaves out because they have been deleted since (spec 0065), for
 * its owner to read before making one: named where the owner keeps them in the Snapshot, marked as deleted, the others
 * only counted. */
export async function deletedInLink(actor: Actor, dashboardId: number, snapshotId: number): Promise<string[]> {
  if (!Number.isInteger(dashboardId) || !Number.isInteger(snapshotId)) throw new Forbidden();
  await assertOwner(actor, "dashboard", dashboardId);
  const s = await snapshotForLink(snapshotId, dashboardId);
  if (!s) return [];
  const { kept, others } = await deletedAmong(actor.workspaceId, actor.personId, s.data.metrics.map((m) => m.id));
  const named = s.data.metrics.filter((m) => kept.has(m.id)).map((m) => `${m.name}${DELETED_MARK}`);
  return others ? [...named, `${others} deleted Metric${others === 1 ? "" : "s"} you may not see`] : named;
}

/** Exactly what the person on the other end of a View Link to this dashboard (or one of its shown Snapshots) would see
 * now, for its owner to look at before agreeing to make it (GLOSSARY: Share Proposal). Only the owner, only while their
 * role may share, and only Metrics they see, as when the link is made; null when there is nothing to show. */
export async function previewViewLink(actor: Actor, dashboardId: number, snapshotId: number | null): Promise<ViewPayload | null> {
  if (!Number.isInteger(dashboardId)) throw new Forbidden();
  await assertOwner(actor, "dashboard", dashboardId);
  assertCan(actor, "share");
  if (snapshotId !== null) {
    const s = await snapshotForLink(snapshotId, dashboardId);
    if (!s) return null;
    const ids = await stillExisting(actor.workspaceId, s.data.metrics.map((m) => m.id));
    await assertSeesMetrics(actor, ids);
    const cut = withoutNamers(s.widgets, ids);
    return snapshotPayload(dashboardId, s, await forReader(actor, cut.widgets, s.data, s.themeId, cut.ids));
  }
  const view = await buildView("dashboard", dashboardId);
  if (!view) return null;
  await assertSeesMetrics(actor, view.data.metrics.map((m) => m.id));
  return view;
}

/** Refuses anyone but the owner of the dashboard or deck, in their workspace. */
async function assertOwner(actor: Actor, type: "dashboard" | "deck", id: number) {
  if (type !== "dashboard" && type !== "deck") throw new Forbidden();
  const { data } = await db().from(table(type)).select("owner_id").eq("id", id).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!data || data.owner_id !== actor.personId) throw new Forbidden();
}

/** Revokes every View Link of a dashboard or deck that is going away: a link must not outlive what it shows (it has no
 * foreign key to its object). Called where the object is deleted, BEFORE the delete, so that a failure here leaves the
 * object and its links alone and the person can try again; it throws when the database refuses. One Audit Log line per
 * link, as the Content page writes. Returns the ids revoked. */
export async function revokeViewLinksOf(actor: Actor, type: "dashboard" | "deck", id: number): Promise<number[]> {
  const { data, error } = await db().from("view_links").update({ revoked_at: new Date().toISOString() }).eq("workspace_id", actor.workspaceId).eq("object_type", type).eq("object_id", id).is("revoked_at", null).select("id");
  if (error) throw new Error("The View Links could not be revoked.");
  const ids = (data ?? []).map((l) => l.id as number);
  for (const linkId of ids) await audit(actor, { kind: "view_link.revoked", object: { type, id }, details: { link_id: linkId, via: `${type}_delete` } });
  return ids;
}

/** Whether the object of a link is gone, so that only the person who made the link may still manage it. */
async function objectGone(actor: Actor, type: "dashboard" | "deck", id: number) {
  const { data } = await db().from(table(type)).select("id").eq("id", id).eq("workspace_id", actor.workspaceId).maybeSingle();
  return !data;
}

/** The View Links of a dashboard or deck, for its owner (never the address, which is shown once when the link is made: only its hash is kept); once the object is deleted, for the links' creator. */
export async function listViewLinks(actor: Actor, type: "dashboard" | "deck", id: number) {
  const gone = type === "deck" || type === "dashboard" ? await objectGone(actor, type, id) : false;
  if (!gone) await assertOwner(actor, type, id);
  let q = db().from("view_links").select("id, label, expires_at, revoked_at, created_at, frozen, show_names, show_notes, snapshot_id, dashboard_snapshots(label, deleted_at)").eq("workspace_id", actor.workspaceId).eq("object_type", type).eq("object_id", id);
  if (gone) q = q.eq("created_by", actor.personId);
  const { data } = await q.order("id", { ascending: false });
  // A deleted object answers like one the person may not see unless they made links to it: ids must not be learnable.
  if (gone && !data?.length) throw new Forbidden();
  return (data ?? []).map((l) => {
    const s = l.dashboard_snapshots as unknown as { label: string; deleted_at: string | null } | null;
    // A link to a deleted Snapshot no longer works: it reads as revoked.
    return { id: l.id, label: l.label, expires_at: l.expires_at, revoked: Boolean(l.revoked_at) || Boolean(s?.deleted_at), created_at: l.created_at, frozen: Boolean(l.frozen), showNames: Boolean(l.show_names), showNotes: Boolean(l.show_notes), snapshotId: (l.snapshot_id as number | null) ?? null, snapshotLabel: s?.label ?? null };
  });
}

/** The ids of what a deck's link is made with: a made deck's slides, or the slide editor's records. */
const partsOf = (document: unknown): string[] =>
  isDescribed(document) ? (document as DeckDescription).slides.map((s) => s.id) : Object.keys((document as { store?: object } | null)?.store ?? {});

/** What a frozen View Link keeps of a view, before sealing. A made deck's description holds headlines, questions and
 * answers (names and typed numbers), so it goes inside the data, which is sealed as one text (spec 0028): none of it is
 * stored readable beside the row, and the re-encryption job moves it with the data. */
function frozenCopy(view: ViewPayload, rests: LinkData["rests"]): ViewPayload {
  const data: LinkData = { ...view.data, rests, provisional: undefined }; // a copy never holds a Provisional value (spec 0149)
  // a Goal tile's note extract is kept as it was, with its note's id; erase for good empties it (`scrubGoalWords`)
  if (view.type !== "deck" || !isDescribed(view.document)) return { ...view, data };
  const withDeck: LinkData = { ...data, document: view.document };
  return { ...view, document: undefined, data: withDeck };
}

/** Makes a View Link to the actor's dashboard or deck, live or frozen, ending on a day within MAX_DAYS; for a
 * dashboard, `snapshotId` makes it show one of its shown Snapshots (spec 0013). A View Link is sharing, so Guests
 * make none. `opts.view` makes a live or frozen link from that very payload (for a dashboard or deck, not a Snapshot). Returns the token. */
export async function createViewLink(actor: Actor, type: "dashboard" | "deck", id: number, input: { label: string; expires: string; frozen: boolean; snapshotId?: number | null; showNames?: boolean; showNotes?: boolean }, opts: { accessKeyId?: number; view?: ViewPayload } = {}): Promise<string> {
  await assertNotMadeUp(actor, "make a View Link");
  if (input?.snapshotId !== undefined && input?.snapshotId !== null) return createSnapshotLink(actor, id, Number(input.snapshotId), input, opts);
  await assertOwner(actor, type, id);
  assertCan(actor, "share");
  await assertMayLeave(actor.workspaceId, "view_link");
  // A link shows what its maker chose: a widget that follows a Tag needs its list fixed first (spec 0038).
  if (type === "dashboard" && (await tagWidgetCount(actor.workspaceId, id)) > 0) throw new Refused("This dashboard has a widget that shows all Metrics with a Tag. Fix the list first, then make the link.");
  const today = new Date().toISOString().slice(0, 10);
  const maxDays = await effectiveLimit("viewLinkDays", actor.workspaceId);
  const latest = new Date(Date.now() + maxDays * 86400000).toISOString().slice(0, 10);
  const asked = String(input?.expires ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asked) || asked < today || asked > latest) throw new Refused(`Pick an end date within ${maxDays} days.`);
  // In a trial a link ends with the trial at the latest. The date asked for is what is written: the database clamps it
  // and remembers it, so subscribing gives it back (`expires` is the date the link really has, for the Audit Log).
  const trialEnd = await trialLastDay(actor.workspaceId);
  const expires = trialEnd && trialEnd < asked ? trialEnd : asked;
  // `opts.view` is a payload the caller already checked (a Share Proposal's): the link is made from exactly it, with no second read in between.
  const view = opts.view ?? await buildView(type, id);
  if (!view) throw new Forbidden();
  // Only what its owner may see goes out.
  // A made Deck's view also lists the offered Metrics its slides draw (already read as `beyond` for this owner, spec 0088 ticket 7):
  // those are judged by the Offer, not by `assertSeesMetrics`, which knows only the Workspace's own.
  const viaOffer = new Set(Object.keys(view.data.offered ?? {}).map(Number));
  await assertSeesMetrics(actor, view.data.metrics.map((m) => m.id).filter((m) => !viaOffer.has(m)));
  // A link is outside the members: not for a calculation over offered numbers the source did not open beyond members (spec 0104 decision 4).
  await assertOutsidersMayReceive(actor.workspaceId, view.data.metrics.map((m) => m.id), actor.personId);
  const token = randomBytes(24).toString("base64url");
  // A frozen link keeps the words it shows, sealed for it with the Workspace Key (spec 0028), so its id is taken first.
  const [linkId] = await reserveIds("view_links", 1);
  const cipher = await workspaceCipher(actor.workspaceId);
  // A frozen copy keeps what its Totals rested on, so closing one takes effect on it too.
  // A frozen copy keeps the notes its owner sees now, whether or not "Show notes" is ticked, since that can be changed
  // later; they are sent only when it is (`viewForLink`).
  const notes = input?.frozen && type === "dashboard" ? await captureNotes(actor, view.data.metrics, view.data.series) : undefined;
  const kept = input?.frozen ? frozenCopy(notes ? { ...view, data: { ...view.data, notes } } : view, await restsNow(actor.workspaceId, view.data)) : view;
  const frozen = input?.frozen ? sealFrozenData(cipher, "view_links", linkId, mapViewWords(kept, sealing(cipher, "view_links", linkId))) : null;
  const { data: made, error: madeError } = await db().from("view_links").insert({ id: linkId, token_hash: hashToken(token), object_type: type, object_id: id, created_by: actor.personId, label: String(input?.label ?? "").slice(0, 80), expires_at: asked, frozen, show_names: input?.showNames === true, show_notes: input?.showNotes === true, metric_ids: [...view.data.metrics.map((m) => m.id), ...Object.keys(view.data.offered ?? {}).map(Number)], widget_ids: view.widgets?.map((w) => w.id) ?? null,
    // Every record the deck has now, not only shapes, or the slides of a made deck: anything added later stays out of
    // a live link.
    shape_ids: type === "deck" ? partsOf(view.document) : null,
    workspace_id: actor.workspaceId }).select("id").single();
  // A trial's limit (ZF437) or any other refusal of the database: no link was made, so no token goes out.
  if (madeError) throw new Refused(trialLimitMessage(madeError.code) ?? "The View Link could not be made. Try again.");
  if (input?.frozen) await scrubErasedGoalWords(actor.workspaceId, kept.data, { table: "view_links", id: linkId }); // a note erased for good while this was being made
  // Never the token: whoever reads the record must not be able to open the link from it.
  await audit(actor, { kind: "view_link.created", object: { type, id, name: view.name }, accessKeyId: opts.accessKeyId, details: { link_id: made?.id ?? null, frozen: Boolean(input?.frozen), show_names: input?.showNames === true, show_notes: input?.showNotes === true, expires_on: expires, metrics: view.data.metrics.length } });
  track(actor, "share_created", { kind: "view_link", on: type });
  return token;
}

/** The end date of a new View Link, checked: from today to `maxDays` ahead (the Workspace's longest life of a View Link). */
export function endDate(expires: unknown, maxDays: number = MAX_DAYS): string {
  const today = new Date().toISOString().slice(0, 10);
  const latest = new Date(Date.now() + maxDays * 86400000).toISOString().slice(0, 10);
  const e = String(expires ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e) || e < today || e > latest) throw new Refused(`Pick an end date within ${maxDays} days.`);
  return e;
}

/** A View Link to one of the actor's dashboard's Snapshots, once it is shown: what it kept and its words, read when
 * the link is opened. Like any View Link, only its dashboard's owner makes one, and only of Metrics they see. */
async function createSnapshotLink(actor: Actor, dashboardId: number, snapshotId: number, input: { label: string; expires: string; showNames?: boolean; showNotes?: boolean }, opts: { accessKeyId?: number } = {}): Promise<string> {
  if (!Number.isInteger(dashboardId) || !Number.isInteger(snapshotId)) throw new Forbidden();
  await assertOwner(actor, "dashboard", dashboardId);
  assertCan(actor, "share");
  await assertMayLeave(actor.workspaceId, "view_link");
  const asked = endDate(input?.expires, await effectiveLimit("viewLinkDays", actor.workspaceId));
  // In a trial a link ends with the trial at the latest. The date asked for is what is written: the database clamps it
  // and remembers it, so subscribing gives it back (`expires` is the date the link really has, for the Audit Log).
  const trialEnd = await trialLastDay(actor.workspaceId);
  const expires = trialEnd && trialEnd < asked ? trialEnd : asked;
  const s = await snapshotForLink(snapshotId, dashboardId, undefined, true);
  // Only a shown Snapshot of this dashboard: a draft is not for anyone else yet.
  if (!s) throw new Refused("Show the Snapshot to everyone with access first, then make a link to it.");
  // A Metric deleted since stays out of every link, whoever keeps it in the Snapshot (spec 0065).
  // The Check-in status is left out of every link, and so are the Metrics only it drew (spec 0124).
  const cutNow = withoutNamers(s.widgets, await stillExisting(actor.workspaceId, s.data.metrics.map((m) => m.id)));
  const shown = cutNow.ids;
  await assertSeesMetrics(actor, shown);
  // A link is outside the members: a Snapshot that keeps a calculation over offered numbers not opened beyond members gets none (spec 0104 decision 4).
  await assertOutsidersMayReceive(actor.workspaceId, shown, actor.personId);
  const token = randomBytes(24).toString("base64url");
  const [linkId] = await reserveIds("view_links", 1);
  const { data: made, error: madeError } = await db().from("view_links").insert({ id: linkId, token_hash: hashToken(token), object_type: "dashboard", object_id: dashboardId, created_by: actor.personId, label: String(input?.label ?? "").slice(0, 80), expires_at: asked, frozen: null, show_names: input?.showNames === true, show_notes: input?.showNotes === true, snapshot_id: snapshotId,
    // The words as the owner sees them now: someone outside reads these, whatever is written in Ziffr later. Sealed for
    // the link with the Workspace Key (spec 0028).
    snapshot_words: sealObject(await workspaceCipher(actor.workspaceId), { table: "view_links", column: "snapshot_words", row: linkId }, s.words), metric_ids: [...shown, ...Object.entries(s.offered ?? {}).filter(([id, t]) => t.state === "available" && t.beyond === true && cutNow.drawn.has(Number(id))).map(([id]) => Number(id))], widget_ids: null, shape_ids: null, workspace_id: actor.workspaceId }).select("id").single();
  // A trial's limit (ZF437) or any other refusal of the database: no link was made, so no token goes out.
  if (madeError) throw new Refused(trialLimitMessage(madeError.code) ?? "The View Link could not be made. Try again.");
  await audit(actor, { kind: "view_link.created", object: { type: "dashboard", id: dashboardId, name: s.name }, accessKeyId: opts.accessKeyId, details: { link_id: made?.id ?? null, frozen: true, show_names: input?.showNames === true, show_notes: input?.showNotes === true, snapshot_id: snapshotId, period: s.label, expires_on: expires, metrics: s.data.metrics.length } });
  track(actor, "share_created", { kind: "view_link", on: "dashboard" });
  return token;
}

/** Switches "Show names" of a View Link on or off (ticket #590), also for one already made: only its owner, only while
 * their role may share, and never for a revoked one. Takes effect the next time the link is opened. */
export async function setViewLinkNames(actor: Actor, linkId: number, showNames: boolean, opts: { accessKeyId?: number } = {}) {
  if (!Number.isInteger(linkId) || typeof showNames !== "boolean") throw new Forbidden();
  const { data: l } = await db().from("view_links").select("object_type, object_id").eq("id", linkId).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!l) throw new Forbidden();
  await assertOwner(actor, l.object_type, l.object_id);
  assertCan(actor, "share");
  const { data: changed } = await db().from("view_links").update({ show_names: showNames }).eq("id", linkId).eq("workspace_id", actor.workspaceId).is("revoked_at", null).select("id");
  if (!changed?.length) return;
  const { data: obj } = await db().from(table(l.object_type)).select("name").eq("id", l.object_id).eq("workspace_id", actor.workspaceId).maybeSingle();
  await audit(actor, { kind: "view_link.names_changed", object: { type: l.object_type, id: l.object_id, name: obj?.name ?? null }, accessKeyId: opts.accessKeyId, details: { link_id: linkId, show_names: showNames } });
}

/** Switches "Show notes" of a View Link on or off (spec 0064), also for one already made: only its owner, only while
 * their role may share, and never for a revoked one. Takes effect the next time the link is opened. */
export async function setViewLinkNotes(actor: Actor, linkId: number, showNotes: boolean, opts: { accessKeyId?: number } = {}) {
  if (!Number.isInteger(linkId) || typeof showNotes !== "boolean") throw new Forbidden();
  const { data: l } = await db().from("view_links").select("object_type, object_id").eq("id", linkId).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!l) throw new Forbidden();
  await assertOwner(actor, l.object_type, l.object_id);
  assertCan(actor, "share");
  const { data: changed } = await db().from("view_links").update({ show_notes: showNotes }).eq("id", linkId).eq("workspace_id", actor.workspaceId).is("revoked_at", null).select("id");
  if (!changed?.length) return;
  const { data: obj } = await db().from(table(l.object_type)).select("name").eq("id", l.object_id).eq("workspace_id", actor.workspaceId).maybeSingle();
  await audit(actor, { kind: "view_link.notes_changed", object: { type: l.object_type, id: l.object_id, name: obj?.name ?? null }, accessKeyId: opts.accessKeyId, details: { link_id: linkId, show_notes: showNotes } });
}

/** Revokes a View Link; its owner may, whatever their role now. */
export async function revokeViewLink(actor: Actor, linkId: number, opts: { accessKeyId?: number } = {}) {
  const { data: l } = await db().from("view_links").select("object_type, object_id, created_by").eq("id", linkId).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!l) throw new Forbidden();
  // Once its object is deleted, the person who made the link may still revoke it.
  if (!((await objectGone(actor, l.object_type, l.object_id)) && l.created_by === actor.personId)) await assertOwner(actor, l.object_type, l.object_id);
  const { data: revoked, error } = await db().from("view_links").update({ revoked_at: new Date().toISOString() }).eq("id", linkId).eq("workspace_id", actor.workspaceId).is("revoked_at", null).select("id");
  if (error) throw new Error("The View Link could not be revoked. Try again.");
  if (!revoked?.length) return;
  const { data: obj } = await db().from(table(l.object_type)).select("name").eq("id", l.object_id).eq("workspace_id", actor.workspaceId).maybeSingle();
  await audit(actor, { kind: "view_link.revoked", object: { type: l.object_type, id: l.object_id, name: obj?.name ?? null }, accessKeyId: opts.accessKeyId, details: { link_id: linkId } });
}
