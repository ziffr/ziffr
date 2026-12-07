// Making and changing a deck Ziffr makes (GLOSSARY: Deck, Deck Description; spec 0069). The owner and Editors change
// the design, show or hide slides, write own headlines and answers and clear them; the name, Theme and footer are saved
// as for every deck (decks.ts). A deck is made only from Metrics its maker sees. Every function takes the Actor first.
import type { DeckDescription, SlideDescription } from "@ziffr/pack/deck-description";
import { checkDescribedDeckTemplateFileValue } from "@ziffr/pack/described-deck-template";
import { visibleDashboards, visibleMetricIds } from "./access";
import { assertCan, Forbidden, Refused, type Actor } from "./actor";
import { templateSlots } from "./dashboard-template-file";
import { db } from "./db";
import { changedDescription, clearedDescription, describedFrom, descriptionAfterDeletion, type DeckChange } from "./deck-edits";
import { describedDeck } from "./deck-form";
import { NOT_A_MADE_DECK } from "./deck-read";
import { describeFromTemplate, type DeckMakingNote } from "./deck-template-slides";
import { deckName, deckRole, setDeckTheme } from "./decks";
import { refuseInDemo } from "./demo";
import { refuseSeeded } from "./demo-seeded-rows";
import { chargeVisitorDeckGrowth } from "./demo-visitor-deck";
import { visitorOptionalText } from "./demo-visitor-words";
import { MADE_DECKS_ON } from "./made-decks-on";
import { deckWithout } from "./metric-delete-rules";
import { assertSeesForCopy, COPY_REFUSED } from "./offered-copies";
import { recordedWidgets } from "./tag-widgets";
import { fillsComplete } from "./team-templates";
import { ensureBaseline, recordVersion } from "./versions";
import { widgetMetricIds } from "./widget-metrics";
import { getMetrics } from "./workspace-data";
import type { DeckTemplateBody, Widget } from "./types";
import { workspaceToday } from "./workspace-clock";

export type { DeckMakingNote } from "./deck-template-slides";

/** A made deck the actor may change: its description, and which of its slides they are sent. */
async function writableDeck(actor: Actor, id: number) {
  if (!Number.isSafeInteger(id)) throw new Forbidden();
  const role = await deckRole(actor, id);
  if (role !== "owner" && role !== "editor") throw new Forbidden();
  // In the demo a deck the seed made is kept as it is.
  await refuseSeeded(actor, "decks", id);
  const { data } = await db().from("decks").select("document, made").eq("id", id).eq("workspace_id", actor.workspaceId).maybeSingle();
  const description = describedDeck(data?.document, data?.made);
  if (!description) throw new Refused(NOT_A_MADE_DECK);
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, await getMetrics(actor.workspaceId));
  return { description, sees: (slide: SlideDescription) => slide.metrics.every((m) => seen.has(m)) };
}

/** Stores a changed description as a Version. In a demo visit what it grows by counts against the visit's writes. */
async function store(actor: Actor, id: number, before: DeckDescription, after: DeckDescription, message?: string) {
  await chargeVisitorDeckGrowth(actor, after, before);
  await ensureBaseline("deck", id, actor.personId);
  await db().from("decks").update({ document: after, updated_at: new Date().toISOString() }).eq("id", id).eq("workspace_id", actor.workspaceId);
  await recordVersion("deck", id, actor.personId, { message });
}

/** Saves a form's change to a made deck: design, show or hide, own headlines and answers. Only slides whose every
 * Metric the actor sees are changed. `change` comes from a browser and is checked whole before anything is written. */
export async function saveMadeDeck(actor: Actor, id: number, change: DeckChange): Promise<void> {
  const { description, sees } = await writableDeck(actor, id);
  const words = (text: string) => String(visitorOptionalText(actor, text, "message"));
  const next = changedDescription(description, change, { sees, words, today: await workspaceToday(actor.workspaceId) });
  await store(actor, id, description, next);
}

/** Clear answers: empties the answers on the slides the actor is sent, for the next meeting. The message gives the
 * change a Version of its own, so the Version before still holds the words. */
export async function clearDeckAnswers(actor: Actor, id: number): Promise<void> {
  const { description, sees } = await writableDeck(actor, id);
  await store(actor, id, description, clearedDescription(description, sees), "Cleared answers");
}

/** Takes the slides that list any of these Metrics off a made deck, as deleting the Metrics does (metric-delete.ts):
 * a slide goes whole, answers included, whatever else it lists. The Version before keeps it. What is left is checked
 * before it is stored (descriptionAfterDeletion), and the deletion goes through either way. */
export async function dropSlidesOfMetrics(actor: Actor, id: number, gone: ReadonlySet<number>): Promise<void> {
  const { description } = await writableDeck(actor, id);
  const { document, slides } = deckWithout(description, gone, true);
  if (slides) await store(actor, id, description, descriptionAfterDeletion(document), "Removed slides of deleted Metrics");
}

/** Makes a new deck, owned by the actor, about the Metrics a dashboard's Widgets draw. The actor opens the dashboard and
 * sees every one of those Metrics, or nothing is made. Guests make nothing. Answers the deck's id. */
export async function makeDeckFromDashboard(actor: Actor, dashboardId: number, opts: { name?: string } = {}): Promise<number> {
  assertCan(actor, "create");
  // Switched off, nothing reaches the database, so the demo's own sentence is said here.
  if (!MADE_DECKS_ON) refuseInDemo(actor);
  if (!MADE_DECKS_ON || !Number.isSafeInteger(dashboardId)) throw new Forbidden();
  const dashboard = (await visibleDashboards(actor.workspaceId, actor.personId)).find((d) => d.id === dashboardId);
  if (!dashboard) throw new Forbidden();
  const { data: rows } = await db().from("widgets").select("*").eq("dashboard_id", dashboardId).eq("workspace_id", actor.workspaceId).order("y").order("x").order("id");
  // A Widget of "all Metrics tagged X" gives the Metrics this person sees now.
  const widgets = await recordedWidgets(actor, (rows ?? []) as Widget[]);
  const ids = [...new Set(widgets.flatMap((w) => widgetMetricIds(w.metric_ids, w.settings)))];
  try {
    // An Offered Metric counts for a member who reads it now (spec 0088 D5): the deck reads it live, and keeps nothing of it.
    await assertSeesForCopy(actor, ids);
  } catch (err) {
    if (err instanceof Forbidden) throw new Refused(err.message === COPY_REFUSED ? COPY_REFUSED : "This dashboard shows a Metric you cannot see, so no slides are made from it.");
    throw err;
  }
  const document = describedFrom(ids);
  // A typed name goes through the demo's text rules; the dashboard's was checked when it was written.
  const name = opts.name === undefined ? deckName(actor, dashboard.name, true) : deckName(actor, opts.name);
  return insertMadeDeck(actor, name, document);
}

/** Writes a new made deck, owned by the actor. One insert with its slides: a refused or failed deck leaves no empty one
 * behind. The only place a deck is marked as made by Ziffr. */
async function insertMadeDeck(actor: Actor, name: string, document: DeckDescription): Promise<number> {
  await chargeVisitorDeckGrowth(actor, document, null);
  const { data, error } = await db().from("decks").insert({ name, document, made: true, owner_id: actor.personId, workspace_id: actor.workspaceId }).select("id").single();
  if (error || !data) throw new Error("The deck could not be created.");
  return data.id;
}

/** Writes a copy of another Workspace's made deck into the actor's: only the Practice Workspace's filling does this
 * (practice-copy.ts), because a Workspace Export carries no such deck. SECURITY: `metricOf` says what each Metric the
 * description lists became here. A slide that lists one with no counterpart, or one that is not of this Workspace, goes
 * whole, so no id of the other Workspace is stored. Answers the new deck's id, or null where the document is not a
 * description Ziffr reads. */
export async function copyMadeDeck(actor: Actor, name: string, from: unknown, metricOf: ReadonlyMap<number, number>): Promise<number | null> {
  assertCan(actor, "create");
  const description = describedDeck(from, true);
  if (!description) return null;
  const here = new Set((await getMetrics(actor.workspaceId)).map((m) => m.id));
  const mapped = (id: number) => here.has(metricOf.get(id) ?? -1);
  const gone = new Set(description.slides.flatMap((s) => s.metrics.filter((m) => !mapped(m))));
  const { document } = deckWithout(description, gone, true);
  const kept = document as DeckDescription;
  const copy = descriptionAfterDeletion({ ...kept, slides: kept.slides.map((s) => ({ ...s, metrics: s.metrics.map((m) => metricOf.get(m)!) })) });
  return insertMadeDeck(actor, deckName(actor, name, true), copy);
}

/** Makes a new deck, owned by the actor, from a Deck Template that lists Slide Types (ziffr.deck-template/4) with its
 * Slots filled (`fills`: Metric ids, by Slot): the whole description is written at once. The actor may create and sees
 * every Metric that fills a Slot, or nothing is made; a slide that would also read a Metric they do not see is left
 * out. It starts with the template's Theme when the Workspace still has it. Answers the deck's id and what Ziffr says
 * of the slides it did not make or cut short. Pack set-up makes its decks with this. */
export async function makeDeckFromTemplate(actor: Actor, input: { template: number; name?: string; fills: number[][] }): Promise<{ id: number; notes: DeckMakingNote[] }> {
  assertCan(actor, "create");
  if (!MADE_DECKS_ON) refuseInDemo(actor);
  const templateId = Number(input.template);
  if (!MADE_DECKS_ON || !Number.isSafeInteger(templateId)) throw new Forbidden();
  const { data: row } = await db().from("team_templates").select("name, body").eq("id", templateId).eq("workspace_id", actor.workspaceId).eq("kind", "deck").maybeSingle();
  if (!row) throw new Forbidden();
  const body = row.body as DeckTemplateBody;
  // Checked again as it is read: what is stored came from a file.
  const file = checkDescribedDeckTemplateFileValue(body.made);
  if (!file.ok) throw new Refused("This Deck Template does not list slides Ziffr can make.");
  const slots = templateSlots(file.value.slots);
  const fills = Array.isArray(input.fills) ? input.fills.slice(0, slots.length).map((f) => (Array.isArray(f) ? [...new Set(f.map(Number).filter(Number.isSafeInteger))].slice(0, 50) : [])) : [];
  if (fills.length !== slots.length || !fillsComplete(slots, fills)) throw new Forbidden();
  const metrics = await getMetrics(actor.workspaceId);
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, metrics);
  if (!fills.every((f) => f.every((m) => seen.has(m)))) throw new Forbidden();
  const { document, notes } = describeFromTemplate(file.value, fills, metrics, (m) => seen.has(m));
  const given = String(input.name ?? "").trim();
  // The template's own name was checked when it was installed; a name typed here is a visitor's words.
  const id = await insertMadeDeck(actor, deckName(actor, given || String(row.name), !given), document);
  if (body.themeId) await setDeckTheme(actor, id, body.themeId).catch(() => undefined); // a Theme removed since: the default
  return { id, notes };
}
