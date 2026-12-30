// Making and changing a deck Ziffr makes (GLOSSARY: Deck, Deck Description; spec 0069). The owner and Editors change
// the design, show or hide slides, write own headlines and answers and clear them; the name, Theme and footer are saved
// as for every deck (decks.ts). A deck is made only from Metrics its maker sees, and a Widget added to one brings only
// Metrics the person adding it sees. Every function takes the Actor first.
import { assertNoRatingOnWidget, ratingIdsAmong, RATING_NOT_ON_A_WIDGET } from "./rating-widget-guard";
import { openRows } from "./sealed-columns";
import { DECK_DESCRIPTION_LIMITS, type DeckDescription, type SlideDescription } from "@ziffr/pack/deck-description";
import { assertRevealConfirmed } from "./reveal-consent";
import { checkDescribedDeckTemplateFileValue } from "@ziffr/pack/described-deck-template";
import { visibleDashboards, visibleToActor } from "./access";
import { assertCan, Forbidden, Refused, type Actor } from "./actor";
import { templateSlots } from "./dashboard-template-file";
import { db } from "./db";
import { specFrom } from "./dashboards";
import { changedDescription, clearedDescription, describedFrom, describedFromDashboard, descriptionAfterDeletion, descriptionAround, descriptionWithSlide, MAX_DECK_METRICS, slideRemovedDescription, widgetSlide, type DeckChange } from "./deck-edits";
import { describedDeck } from "./deck-form";
import { drawnOfSnapshot, keptForm, partIsCut, readKeptSlides, showsRating } from "./deck-kept-slides";
import { sectionPages } from "./deck-drawing/section-pages";
import { assertDeckFits, SECTION_SUMMARY_SLIDE, sectionsForDeck, sectionsLeftOut, slideCount } from "./deck-sections";
import { snapshotSlides } from "./deck-snapshots";
import { importSeedOf } from "./deck-templates";
import { NOT_A_MADE_DECK } from "./deck-read";
import { describeFromTemplate, NoSlide, type DeckMakingNote } from "./deck-template-slides";
import { deckName, deckRole, keyWrote, setDeckFontSet, setDeckTheme } from "./decks";
import { refuseInDemo } from "./demo";
import { refuseSeeded } from "./demo-seeded-rows";
import { chargeVisitorDeckGrowth } from "./demo-visitor-deck";
import { visitorSharedStaysSeen } from "./demo-visitor-sharing";
import { visitorOptionalText } from "./demo-visitor-words";
import { MADE_DECKS_ON } from "./made-decks-on";
import { deckWithout } from "./metric-delete-rules";
import { assertSeesForCopy, COPY_REFUSED } from "./offered-copies";
import { notOwn } from "./offered-dashboards";
import { assertDeckOfferedCap, offeredFillSources, slotsRefusingOffered } from "./offered-deck";
import { DECK_OFFERED_REFUSED } from "./offered-limits";
import { recordedWidgets } from "./tag-widgets";
import { assertSeesMetrics } from "./sharing";
import { SNAPSHOT_PART_LIMITS } from "./snapshot-parts";
import { shownForReader } from "./snapshots";
import { fillsComplete } from "./team-templates";
import { ensureBaseline, recordVersion } from "./versions";
import { isSection } from "./section-rules";
import { widgetMetricIds } from "./widget-metrics";
import { getMetrics } from "./workspace-data";
import type { DeckTemplateBody, Widget, Slot } from "./types";
import { allDeckMetricIds } from "./visibility";
import { workspaceToday } from "./workspace-clock";

export type { DeckMakingNote } from "./deck-template-slides";

/** What is said when an older deck names no Metric the actor sees. */
const NOTHING_TO_MAKE = "This deck shows no Metric you can see, so there is nothing to make slides from.";

/** What is said of a Deck Template drawn in the old editor that names no Metric. */
const NOTHING_IN_TEMPLATE = "This Deck Template was drawn in the old editor and names no Metric, so there are no slides to make from it.";

/** The refusal of such a template: a NoSlide, so Pack set-up passes over it and goes on. */
class NothingInTemplate extends NoSlide {
  constructor() {
    super();
    this.message = NOTHING_IN_TEMPLATE;
  }
}

/** A made deck the actor may change: its description, and which of its slides they are sent. */
export async function writableDeck(actor: Actor, id: number) {
  if (!Number.isSafeInteger(id)) throw new Forbidden();
  const role = await deckRole(actor, id);
  if (role !== "owner" && role !== "editor") throw new Forbidden();
  // In the demo a deck the seed made is kept as it is.
  await refuseSeeded(actor, "decks", id);
  const { data } = await db().from("decks").select("document, made").eq("id", id).eq("workspace_id", actor.workspaceId).maybeSingle();
  const description = describedDeck(data?.document, data?.made);
  if (!description) throw new Refused(NOT_A_MADE_DECK);
  const seen = await visibleToActor(actor, await getMetrics(actor.workspaceId));
  // A Snapshot Part lists no Metric: whether they are sent it, and all of it, is asked of its Snapshot.
  const parts = await readKeptSlides(actor, description.slides);
  return { description, sees: (slide: SlideDescription) => (slide.type === "snapshot" ? parts.has(slide.id) && !partIsCut(parts.get(slide.id)) : slide.metrics.every((m) => seen.has(m))) };
}

/** Stores a changed description as a Version. In a demo visit what it grows by counts against the visit's writes. */
async function store(actor: Actor, id: number, before: DeckDescription, after: DeckDescription, message?: string, confirmReveal?: boolean, expectedCount?: number, seen?: string) {
  // Slides that draw a Metric the deck did not draw before are shown to everyone the deck is shared with: asked first (#2949).
  const had = new Set(before.slides.flatMap((x) => (x.type === "snapshot" ? [] : x.metrics)));
  await assertRevealConfirmed(actor, { type: "deck", id }, after.slides.flatMap((x) => (x.type === "snapshot" ? [] : x.metrics)).filter((m) => !had.has(m)), confirmReveal, expectedCount);
  await chargeVisitorDeckGrowth(actor, after, before);
  // A Rating already on a slide stays; none is added (rating-widget-guard.ts).
  await assertNoRatingOnWidget(actor.workspaceId, after.slides.flatMap((x) => (x.type === "snapshot" ? [] : x.metrics)), [...had]);
  // A Goal tile of a Snapshot is no slide: its Rating would be drawn as raw numbers. Asked of each Snapshot part newly on the deck.
  const was = new Set(before.slides.map((x) => x.id));
  for (const x of after.slides) {
    if (x.type !== "snapshot" || was.has(x.id)) continue;
    const s = await shownForReader(actor, x.snapshot.id, { noGoals: true });
    const w = s && s !== "deleted" ? s.widgets.find((y) => y.id === x.snapshot.part) : undefined;
    if (s && s !== "deleted" && w && showsRating(s, w)) throw new Refused(RATING_NOT_ON_A_WIDGET);
  }
  // At most 20 offered Metrics: a Deck saved over it before may still change, but not gain one (spec 0100 decision 6).
  await assertDeckOfferedCap(actor.workspaceId, after, before);
  await ensureBaseline("deck", id, actor.personId);
  const write = (more: { written_by_key?: false }) => db().from("decks").update({ document: after, updated_at: new Date().toISOString(), ...keyWrote(actor), ...more }).eq("id", id).eq("workspace_id", actor.workspaceId);
  // The person's save takes the key mark off only where the deck is still the one their page showed, in the same update.
  const cleared = seen && !actor.viaKey && !actor.key ? (await write({ written_by_key: false }).eq("updated_at", seen).select("id")).data?.length : 0;
  if (!cleared) await write({});
  await recordVersion("deck", id, actor.personId, { message });
}

/** Saves a form's change to a made deck: design, show or hide, own headlines and answers. Only slides whose every
 * Metric the actor sees are changed. `change` comes from a browser and is checked whole before anything is written.
 * `seen` is the revision the person's page showed: only a save on it takes the key mark off. */
export async function saveMadeDeck(actor: Actor, id: number, change: DeckChange, opts: { confirmReveal?: boolean; seen?: string } = {}): Promise<void> {
  const { description, sees } = await writableDeck(actor, id);
  const words = (text: string) => String(visitorOptionalText(actor, text, "message"));
  const next = changedDescription(description, change, { sees, words, today: await workspaceToday(actor.workspaceId) });
  await store(actor, id, description, next, undefined, opts.confirmReveal, undefined, opts.seen);
}

/** Clear answers: empties the answers on the slides the actor is sent, for the next meeting. The message gives the
 * change a Version of its own, so the Version before still holds the words. */
export async function clearDeckAnswers(actor: Actor, id: number): Promise<void> {
  const { description, sees } = await writableDeck(actor, id);
  await store(actor, id, description, clearedDescription(description, sees), "Cleared answers");
}

/** Takes one slide off a made deck, answers included. The change records a Version of its own, so the Version before still holds the slide. */
export async function removeMadeDeckSlide(actor: Actor, id: number, slideId: unknown): Promise<void> {
  const { description, sees } = await writableDeck(actor, id);
  await store(actor, id, description, slideRemovedDescription(description, slideId, sees), "Removed a slide");
}

/** Takes the slides that list any of these Metrics off a made deck, as deleting the Metrics does (metric-delete.ts):
 * a slide goes whole, answers included, whatever else it lists; a Section only loses the cards that draw one. The Version before keeps it. What is left is checked
 * before it is stored (descriptionAfterDeletion), and the deletion goes through either way. */
export async function dropSlidesOfMetrics(actor: Actor, id: number, gone: ReadonlySet<number>): Promise<void> {
  const { description } = await writableDeck(actor, id);
  const { document, slides, trimmed } = deckWithout(description, gone, true);
  if (slides || trimmed) await store(actor, id, description, descriptionAfterDeletion(document), "Removed slides of deleted Metrics");
}

/** Makes a new deck, owned by the actor, about the Metrics a dashboard's Widgets draw. The actor opens the dashboard and
 * sees every one of those Metrics, or nothing is made. Its Sections become slides of their own, without those in `leaveOut` (ids of their bars); too many slides throw DeckTooLong.
 * Guests make nothing. Answers the deck's id. */
export async function makeDeckFromDashboard(actor: Actor, dashboardId: number, opts: { name?: string; leaveOut?: unknown } = {}): Promise<number> {
  assertCan(actor, "create");
  // Switched off, nothing reaches the database, so the demo's own sentence is said here.
  if (!MADE_DECKS_ON) refuseInDemo(actor);
  if (!MADE_DECKS_ON || !Number.isSafeInteger(dashboardId)) throw new Forbidden();
  const dashboard = (await visibleDashboards(actor.workspaceId, actor.personId)).find((d) => d.id === dashboardId);
  if (!dashboard) throw new Forbidden();
  const { data: rows } = await db().from("widgets").select("*").eq("dashboard_id", dashboardId).eq("workspace_id", actor.workspaceId).order("y").order("x").order("id");
  // A Widget of "all Metrics tagged X" gives the Metrics this person sees now.
  const widgets = await recordedWidgets(actor, (await openRows("widgets", actor.workspaceId, rows ?? [])) as Widget[]);
  // A Rating placed on the dashboard before the rule has no slide: it shows on its own page (rating-widget-guard.ts).
  const drawn = [...new Set(widgets.flatMap((w) => widgetMetricIds(w.metric_ids, w.settings)))];
  const rated = new Set(await ratingIdsAmong(actor.workspaceId, drawn));
  const ids = drawn.filter((m) => !rated.has(m));
  try {
    // An Offered Metric counts for a member who reads it now (spec 0088 D5): the deck reads it live, and keeps nothing of it.
    await assertSeesForCopy(actor, ids);
    await assertProgramSees(actor, ids);
  } catch (err) {
    if (err instanceof Forbidden) throw new Refused(err.message === COPY_REFUSED ? COPY_REFUSED : "This dashboard shows a Metric you cannot see, so no slides are made from it.");
    throw err;
  }
  const placed = widgets.map((w) => ({ ...w, metrics: isSection(w) ? [] : widgetMetricIds(w.metric_ids, w.settings).filter((m) => !rated.has(m)) }));
  const document = describedFromDashboard(placed, new Set(await notOwn(actor.workspaceId, ids)), sectionsLeftOut(opts.leaveOut));
  // A typed name goes through the demo's text rules; the dashboard's was checked when it was written.
  const name = opts.name === undefined ? deckName(actor, dashboard.name, true) : deckName(actor, opts.name);
  return insertMadeDeck(actor, name, document);
}

/** A key or an assistant gets no slide of a Metric a program may not read, whatever its creator sees. */
async function assertProgramSees(actor: Actor, ids: number[]): Promise<void> {
  if (!actor.viaKey) return;
  const seen = await visibleToActor(actor, await getMetrics(actor.workspaceId));
  if (!ids.every((m) => seen.has(m))) throw new Forbidden();
}

/** A Widget as the one slide it adds. The actor opens the Widget (specFrom) and sees every Metric it draws; a Widget of
 * "all Metrics tagged X" gives the Metrics they see now and follows the Tag no more. Only ids and the Widget's title go
 * onto the slide: no number and no setting. */
async function slideFromWidget(actor: Actor, widgetId: number, slideId: string) {
  if (!Number.isSafeInteger(widgetId) || widgetId <= 0) throw new Forbidden();
  const spec = await specFrom(actor, { type: "widget", id: widgetId });
  const [widget] = await recordedWidgets(actor, [{ ...spec, id: widgetId } as unknown as Widget]);
  const ids = widgetMetricIds(widget.metric_ids ?? [], widget.settings);
  // Checked again on the list as it is stored: a Share of the deck opens exactly these.
  await assertSeesMetrics(actor, ids);
  await assertProgramSees(actor, ids);
  return { title: spec.title, slide: widgetSlide({ template: widget.template, title: spec.title }, ids, slideId) };
}

/** A slide id nobody has had: that of a slide removed earlier may still be on a View Link's list. */
const freshId = () => `sl_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;

/** The slides a shown Snapshot adds to a made deck: one Snapshot Part per Widget the person may see that a slide can
 * draw, in reading order. A slide holds the two ids alone, so a Share of the deck opens nothing of the Snapshot. Who may
 * is `snapshotSlides`' answer. The opening words and the Widgets' own sentences have no Slide Type and stay behind. */
async function slidesFromSnapshot(actor: Actor, snapshotId: number, leaveOut: readonly number[] = []): Promise<{ name: string; slides: SlideDescription[]; sections: ReturnType<typeof sectionsForDeck>["sections"] }> {
  const { name } = await snapshotSlides(actor, snapshotId);
  const s = await shownForReader(actor, snapshotId, { noGoals: true });
  if (!s || s === "deleted") throw new Forbidden();
  // A Section is one part with its cards on it, so they are not added singly; one that starts folded stands at the end.
  const { above, sections } = sectionsForDeck(drawnOfSnapshot(s), leaveOut);
  const single = new Set(above.map((w) => w.id));
  const parts = [...s.widgets.filter((w) => single.has(w.id) && keptForm(s, w)).map((w) => w.id), ...[false, true].flatMap((last) => sections.filter((x) => Boolean(x.options.appendix) === last).map((x) => x.id))];
  const slides = parts.map((part): SlideDescription => (
    { id: freshId(), type: "snapshot", metrics: [], options: {}, headline: null, hidden: false, answers: [], snapshot: { id: snapshotId, part } }
  ));
  if (!slides.length) throw new Refused("Nothing in this Snapshot can become a slide: no part you see in it draws a Metric.");
  return { name, slides, sections };
}

/** How many slides the parts of a Snapshot take: a Section as many as its cards need. */
const slidesTaken = ({ slides, sections }: Awaited<ReturnType<typeof slidesFromSnapshot>>) => slides.length - sections.length + sections.reduce((n, x) => n + sectionPages(x.options.cards).length, 0);

/** Adds a Snapshot's parts as new slides at the end of a made deck (specs 0061 and 0069). Owner and Editors only, never
 * a Guest and never a deck the demo came with. Nothing already on the deck changes, and all slides are added or none. */
export async function addSnapshotToMadeDeck(actor: Actor, id: number, snapshotId: number): Promise<void> {
  assertCan(actor, "create");
  const { description } = await writableDeck(actor, id);
  const added = await slidesFromSnapshot(actor, snapshotId);
  const { slides } = added;
  const count = description.slides.reduce((n, x) => n + slideCount(x), 0) + slidesTaken(added);
  if (added.sections.length && count > DECK_DESCRIPTION_LIMITS.slides) throw new Refused(`With this Snapshot the deck would have ${count} slides, and a deck takes ${DECK_DESCRIPTION_LIMITS.slides} at most. Make a new deck from it, where you can leave Sections out.`);
  const drawn = new Set([snapshotId, ...description.slides.flatMap((s) => (s.type === "snapshot" ? [s.snapshot.id] : []))]);
  if (drawn.size > SNAPSHOT_PART_LIMITS.snapshots) throw new Refused(`A deck draws ${SNAPSHOT_PART_LIMITS.snapshots} Snapshots at most. Hiding slides does not free room: make a new deck.`);
  await store(actor, id, description, slides.reduce(descriptionWithSlide, description), "Added a Snapshot");
}

/** A new made deck of a Snapshot's parts, owned by the actor and named after its dashboard and period. The Snapshot is
 * checked first, so a refused one leaves no deck behind. `leaveOut` and DeckTooLong as for a deck of a Dashboard. Answers the deck's id. */
export async function makeMadeDeckFromSnapshot(actor: Actor, snapshotId: number, opts: { leaveOut?: unknown } = {}): Promise<number> {
  assertCan(actor, "create");
  // Switched off, nothing reaches the database, so the demo's own sentence is said here.
  if (!MADE_DECKS_ON) refuseInDemo(actor);
  if (!MADE_DECKS_ON) throw new Forbidden();
  const made = await slidesFromSnapshot(actor, snapshotId, sectionsLeftOut(opts.leaveOut));
  const { name, sections } = made;
  // With the cover, the last slide and the Summary of two or more Sections.
  const contents: SlideDescription[] = sections.length > 1 ? [{ id: freshId(), type: SECTION_SUMMARY_SLIDE, metrics: [], options: {}, headline: null, hidden: false, answers: [] }] : [];
  if (sections.length) assertDeckFits(2 + contents.length + slidesTaken(made), sections);
  const [first, ...rest] = [...contents, ...made.slides];
  const document = rest.reduce(descriptionWithSlide, descriptionAround(first!));
  return insertMadeDeck(actor, deckName(actor, name, true), document);
}

/** Adds a Widget as a new slide at the end of a made deck (spec 0069). Owner and Editors only; never a deck the demo came
 * with. Everyone the deck is shared with then sees the slide's Metrics, as with any slide; a View Link made before keeps
 * to the slides it had. */
export async function addWidgetToMadeDeck(actor: Actor, id: number, widgetId: number, opts: { confirmReveal?: boolean; expectedCount?: number } = {}): Promise<void> {
  assertCan(actor, "create");
  const { description } = await writableDeck(actor, id);
  // A random id: that of a slide removed earlier may still be on a View Link's list, which must not show this one.
  const { slide } = await slideFromWidget(actor, widgetId, freshId());
  // The deck's owner and everyone it is shared with see the slide's Metrics: the person who adds it says they know (#2949).
  await assertRevealConfirmed(actor, { type: "deck", id }, slide.metrics, opts.confirmReveal, opts.expectedCount);
  const next = descriptionWithSlide(description, slide);
  // A deck that is shared shows only Metrics its recipients see (spec 0051, ticket 11).
  await visitorSharedStaysSeen(actor, "deck", id, slide.metrics);
  // The message gives the slide a Version of its own.
  await store(actor, id, description, next, "Added a slide", opts.confirmReveal, opts.expectedCount);
}

/** Makes a new deck, owned by the actor, holding one Widget as its slide, named after the Widget: its title, or without
 * one the first Metric it draws (which `slideFromWidget` checked the actor sees). A refused Widget leaves no deck behind. Answers the deck's id. */
export async function makeDeckFromWidget(actor: Actor, widgetId: number): Promise<number> {
  assertCan(actor, "create");
  if (!MADE_DECKS_ON) refuseInDemo(actor);
  if (!MADE_DECKS_ON) throw new Forbidden();
  const { title, slide } = await slideFromWidget(actor, widgetId, "sl_widget");
  const name = title || (await getMetrics(actor.workspaceId)).find((m) => m.id === slide.metrics[0])?.name;
  // The title and a Metric's name were checked when they were written (or are the seed's).
  return insertMadeDeck(actor, deckName(actor, name || "New deck", true), descriptionAround(slide));
}

/** Writes a new made deck, owned by the actor. One insert with its slides: a refused or failed deck leaves no empty one
 * behind. The only place a deck is marked as made by Ziffr. */
async function insertMadeDeck(actor: Actor, name: string, document: DeckDescription): Promise<number> {
  await assertNoRatingOnWidget(actor.workspaceId, document.slides.flatMap((x) => (x.type === "snapshot" ? [] : x.metrics)));
  await chargeVisitorDeckGrowth(actor, document, null);
  await assertDeckOfferedCap(actor.workspaceId, document);
  const { data, error } = await db().from("decks").insert({ name, document, made: true, written_by_key: Boolean(actor.viaKey), owner_id: actor.personId, workspace_id: actor.workspaceId }).select("id").single();
  if (error || !data) throw new Error("The deck could not be created.");
  return data.id;
}

/** "Make the slides again": a new made deck, owned by the actor, about the Metrics an older deck names. The old deck is
 * left as it is. The actor opens it and may create; only Metrics they see themselves go into the new one, so nothing is
 * told or shown that they did not have. None of the old deck's words are copied. Answers the new deck's id. */
export async function makeDeckAgain(actor: Actor, deckId: number): Promise<number> {
  assertCan(actor, "create");
  // Not open to the demo's visitors yet: refused before anything is read.
  refuseInDemo(actor);
  if (!MADE_DECKS_ON || !Number.isSafeInteger(deckId) || !(await deckRole(actor, deckId))) throw new Forbidden();
  const { data } = await db().from("decks").select("name, document, made, theme_id").eq("id", deckId).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (!data || describedDeck(data.document, data.made) !== undefined) throw new Forbidden();
  const waiting = importSeedOf(data.document);
  const named = waiting ? waiting.fills.flat() : allDeckMetricIds(data.document, false);
  const seen = await visibleToActor(actor, await getMetrics(actor.workspaceId));
  const rated = new Set(await ratingIdsAmong(actor.workspaceId, named));
  const ids = [...new Set(named)].filter((m) => seen.has(m) && !rated.has(m));
  if (!ids.length) throw new Refused(NOTHING_TO_MAKE);
  // The old deck's name was checked when it was written.
  const id = await insertMadeDeck(actor, deckName(actor, String(data.name), true), describedFrom(ids.slice(0, MAX_DECK_METRICS)));
  if (data.theme_id) await setDeckTheme(actor, id, data.theme_id).catch(() => undefined); // a Theme removed since: the default
  return id;
}

/** Makes a new deck, owned by the actor, from a Deck Template that lists Slide Types (ziffr.deck-template/4) with its
 * Slots filled (`fills`: Metric ids, by Slot): the whole description is written at once. The actor may create and sees
 * every Metric that fills a Slot, or nothing is made; a slide that would also read a Metric they do not see is left
 * out. It starts with the template's Theme when the Workspace still has it. Answers the deck's id and what Ziffr says
 * of the slides it did not make or cut short. Pack set-up makes its decks with this.
 * A template drawn in the old editor (ziffr.deck-template/1 to /3) still serves: Ziffr makes its own slides about the
 * Metrics in its Slots, and the template's words and layout are left out. One with no Slot to fill makes nothing. */
export async function makeDeckFromTemplate(actor: Actor, input: { template: number; name?: string; fills: number[][] }): Promise<{ id: number; notes: DeckMakingNote[] }> {
  assertCan(actor, "create");
  if (!MADE_DECKS_ON) refuseInDemo(actor);
  const templateId = Number(input.template);
  if (!MADE_DECKS_ON || !Number.isSafeInteger(templateId)) throw new Forbidden();
  const { data: row } = await db().from("team_templates").select("name, slots, body").eq("id", templateId).eq("workspace_id", actor.workspaceId).eq("kind", "deck").maybeSingle();
  if (!row) throw new Forbidden();
  const body = row.body as DeckTemplateBody;
  // Checked again as it is read: what is stored came from a file.
  const file = body.made === undefined ? null : checkDescribedDeckTemplateFileValue(body.made);
  if (file && !file.ok) throw new Refused("This Deck Template does not list slides Ziffr can make.");
  const slots = file ? templateSlots(file.value.slots) : Array.isArray(row.slots) ? (row.slots as Slot[]) : [];
  const fills = Array.isArray(input.fills) ? input.fills.slice(0, slots.length).map((f) => (Array.isArray(f) ? [...new Set(f.map(Number).filter(Number.isSafeInteger))].slice(0, 50) : [])) : [];
  if (fills.length !== slots.length || !fillsComplete(slots, fills)) throw new Forbidden();
  const metrics = await getMetrics(actor.workspaceId);
  const seen = await visibleToActor(actor, metrics);
  // An Offered Metric may fill a Slot only where every slide that reads the Slot can draw one (spec 0100 decision 4): refused in words that name nothing.
  const others = [...new Set(fills.flat())].filter((m) => !seen.has(m));
  // The visibility check comes first (a Metric they may not see is the same Forbidden as ever); only then the slide-type refusal.
  // A key or an assistant fills with no offered number: the same Forbidden as for any Metric it may not read.
  if (others.length && actor.viaKey) throw new Forbidden();
  const offered = others.length ? await offeredFillSources(actor, others) : [];
  if (others.length && fills.some((f, i) => slotsRefusingOffered(file ? file.value : null, slots.length)[i] && f.some((m) => others.includes(m)))) throw new Refused(DECK_OFFERED_REFUSED);
  const sees = (m: number) => seen.has(m) || offered.some((o) => o.id === m);
  if (!fills.every((f) => f.every(sees))) throw new Forbidden();
  if (!file && !fills.some((f) => f.length)) throw new NothingInTemplate();
  const { document, notes } = file ? describeFromTemplate(file.value, fills, [...metrics, ...offered], sees) : { document: describedFrom(fills.flat().slice(0, MAX_DECK_METRICS)), notes: [] };
  const given = String(input.name ?? "").trim();
  // The template's own name was checked when it was installed; a name typed here is a visitor's words.
  const id = await insertMadeDeck(actor, deckName(actor, given || String(row.name), !given), document);
  if (body.themeId) await setDeckTheme(actor, id, body.themeId).catch(() => undefined); // a Theme removed since: the default
  if (body.fontSet) await setDeckFontSet(actor, id, body.fontSet).catch(() => undefined); // fonts no longer offered: the Theme's
  return { id, notes };
}
