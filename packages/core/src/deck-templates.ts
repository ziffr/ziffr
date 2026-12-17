// Deck Templates (spec 0030, GLOSSARY: Deck Template, Slot): listing them and starting a deck from one. Every
// function takes the Actor first. A deck made from a template is the actor's own, independent copy, and every Metric
// that fills a Slot must be one the actor sees. Saving a deck as a template is in templates.ts.
import { assertNoRatingOnWidget } from "./rating-widget-guard";
import { checkDescribedDeckTemplateFileValue } from "@ziffr/pack/described-deck-template";
import { slotsRefusingOffered } from "./offered-deck";
import { revokeViewLinksOf } from "./view-links";
import { db } from "./db";
import { assertCan, can, Forbidden, type Actor } from "./actor";
import { visibleMetricIds } from "./access";
import { createDeck, setDeckFontSet, setDeckTheme } from "./decks";
import { fontSet } from "./font-sets";
import { MADE_DECKS_ON } from "./made-decks-on";
import { metricChoices } from "./dashboard-templates";
import { assertSeesMetrics } from "./sharing";
import { fillsComplete, fromSlideLayout } from "./team-templates";
import { widgetMetricIds } from "./widget-metrics";
import { textMetricIds } from "./slide-text";
import { assertWidgetDesigns } from "./widget-designs";
import { getMetrics } from "./workspace-data";
import type { DeckTemplate, SlideBody, WidgetSettings } from "./types";

/** A Deck Template as a person picks one: its Slots with the suggested Metrics this person sees, how many slides its
 * deck gets, and whether Ziffr makes them (it lists Slide Types) or they are drawn in the slide editor. */
export type DeckTemplateSummary = Pick<DeckTemplate, "id" | "owner_id" | "name" | "description" | "slots"> & { slides: number; made: boolean; offeredRefused: boolean[] };

/** A Deck Template of the actor's Workspace by id, or null. */
async function deckTemplate(actor: Pick<Actor, "workspaceId" | "role">, id: number): Promise<DeckTemplate | null> {
  // A Guest creates nothing, so no team template is theirs to read, not even by id (rule 3).
  if (!Number.isInteger(id) || actor.role === "guest") return null;
  const { data } = await db().from("team_templates").select("id, owner_id, kind, name, description, view, slots, body, w, h, updated_at").eq("id", id).eq("workspace_id", actor.workspaceId).eq("kind", "deck").maybeSingle();
  const found = (data as DeckTemplate | null) ?? null;
  // One that lists Slide Types has no drawn slides to start from: `makeDeckFromTemplate` (deck-write.ts) makes its deck.
  return found?.body.made ? null : found;
}

/** The team's Deck Templates. A Slot's suggested Metrics are cut to the ones this person sees (rule 3). */
export async function listDeckTemplates(actor: Pick<Actor, "workspaceId" | "personId"> & Pick<Actor, "role">): Promise<DeckTemplateSummary[]> {
  // A Guest creates nothing, so the team's templates are not theirs to read (rule 3).
  if (actor.role === "guest") return [];
  const { data } = await db().from("team_templates").select("id, owner_id, name, description, slots, body").eq("workspace_id", actor.workspaceId).eq("kind", "deck").order("name");
  const rows = ((data ?? []) as Pick<DeckTemplate, "id" | "owner_id" | "name" | "description" | "slots" | "body">[]).filter((t) => MADE_DECKS_ON || !t.body.made);
  if (!rows.length) return [];
  const seen = await visibleMetricIds(actor.workspaceId, actor.personId, await getMetrics(actor.workspaceId));
  return rows.map((t) => ({
    id: t.id, owner_id: t.owner_id, name: t.name, description: t.description, made: !!t.body.made,
    // A deck Ziffr makes ends with the about slide, which no template lists.
    slides: t.body.made ? t.body.made.slides.length + (t.body.made.about === false ? 0 : 1) : t.body.slides.length,
    slots: t.slots.map((s) => ({ label: s.label, multiple: s.multiple, exampleIds: (s.exampleIds ?? []).filter((id) => seen.has(id)) })),
    // Which Slots refuse an Offered Metric (spec 0100 decision 4): the picker says so; `makeDeckFromTemplate` enforces it.
    offeredRefused: (() => { const file = t.body.made === undefined ? null : checkDescribedDeckTemplateFileValue(t.body.made); return slotsRefusingOffered(file?.ok ? file.value : null, t.slots.length); })(),
  }));
}

/** What starting a deck from a template offers: the team's Deck Templates, and the Metrics this person may fill Slots
 * with (id and name only). Nothing for a Guest, who creates nothing. */
export async function deckTemplateChoices(actor: Actor): Promise<{ templates: DeckTemplateSummary[]; metrics: { id: number; name: string }[] }> {
  if (!can(actor, "create")) return { templates: [], metrics: [] };
  const templates = await listDeckTemplates(actor);
  return { templates, metrics: templates.length ? (await metricChoices(actor)).choices : [] };
}

/** Reads the fills of a Deck Template's Slots, as they travel in a link: Metric ids, Slots apart by ";", ids by ",". */
export function readFills(text: unknown): number[][] {
  return String(text ?? "").slice(0, 2000).split(";").slice(0, 50).map((f) => f.split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 50));
}

/** Writes the fills of a template's Slots for a link; `readFills` reads them back. */
export const writeFills = (fills: number[][]) => fills.map((f) => f.join(",")).join(";");

/** The Deck Template and fills a deck imported from a Workspace Export waits to be laid out with (its document holds
 * only that, until the editor first saves it), or null for any other deck. Only whole numbers are read from it. */
export function importSeedOf(document: unknown): { template: number; fills: number[][] } | null {
  const seed = (document as { importSeed?: { template?: unknown; fills?: unknown } } | null)?.importSeed;
  if (!seed || !Number.isSafeInteger(seed.template) || (seed.template as number) <= 0 || !Array.isArray(seed.fills)) return null;
  return { template: seed.template as number, fills: seed.fills.slice(0, 50).map((f) => (Array.isArray(f) ? f.map(Number).filter(Number.isSafeInteger).slice(0, 50) : [])) };
}

/** Checks that every Metric a template's widgets and text boxes would draw, with these fills, is one the actor sees. */
async function checkedFills(actor: Actor, t: DeckTemplate, fills: number[][]) {
  if (!fillsComplete(t.slots, fills)) throw new Forbidden();
  const made = t.body.slides.flatMap((s) => fromSlideLayout(s, fills));
  const ids = made.flatMap(textMetricIds).concat(made.filter((sh) => sh.type === "ziffr-widget").flatMap((sh) => {
    let settings: WidgetSettings = {};
    try { settings = JSON.parse(String(sh.props.settings ?? "{}")); } catch { /* a template's own settings are written by the core */ }
    return widgetMetricIds((sh.props.metricIds as number[]) ?? [], settings);
  }));
  await assertSeesMetrics(actor, ids);
  await assertNoRatingOnWidget(actor.workspaceId, ids);
}

/** Makes an empty deck owned by the actor for a Deck Template, its Slots filled; it starts with the template's Theme
 * when the Workspace still has it, and with its Font Set. The deck's slides are laid out when it is first opened
 * (`deckTemplateSeed`). */
export async function createDeckFromTemplate(actor: Actor, input: { template: number; name: string; fills: number[][] }): Promise<number> {
  assertCan(actor, "create");
  const t = await deckTemplate(actor, Number(input.template));
  if (!t) throw new Forbidden();
  const fills = Array.isArray(input.fills) ? input.fills.map((f) => (Array.isArray(f) ? f.map(Number).filter(Number.isInteger).slice(0, 50) : [])).slice(0, t.slots.length) : [];
  await checkedFills(actor, t, fills);
  const given = String(input.name ?? "").trim();
  // The template's own name was checked when it was saved (or is the seed's); a name typed here is a visitor's words.
  const id = await createDeck(actor, given || t.name, { derived: !given });
  if (t.body.themeId) await setDeckTheme(actor, id, t.body.themeId).catch(() => undefined); // a Theme removed since: the default
  const fonts = fontSet(t.body.fontSet)?.key;
  if (fonts) {
    // The deck was made a moment ago: if it cannot keep the fonts it goes again, rather than staying behind.
    await setDeckFontSet(actor, id, fonts).catch(async (e) => {
      await revokeViewLinksOf(actor, "deck", id);
      await db().from("decks").delete().eq("id", id).eq("workspace_id", actor.workspaceId);
      throw e;
    });
  }
  return id;
}

/** Makes a deck from a Deck Template as `createDeckFromTemplate` does, and keeps the template and its fills in it, so
 * that it shows its filled slides however it is first opened, also presented (for the guided Pack set-up). The same
 * checks: the actor may create, and sees every Metric. Nothing is left behind when it cannot be kept. */
export async function createFilledDeck(actor: Actor, input: { template: number; name: string; fills: number[][] }): Promise<number> {
  const id = await createDeckFromTemplate(actor, input);
  const { error } = await db().from("decks").update({ document: { importSeed: { template: Number(input.template), fills: input.fills } } }).eq("id", id).eq("workspace_id", actor.workspaceId);
  if (error) {
    await revokeViewLinksOf(actor, "deck", id);
    await db().from("decks").delete().eq("id", id).eq("workspace_id", actor.workspaceId);
    throw new Error("The deck could not be created.");
  }
  return id;
}

/** What a new deck lays out from a Deck Template: its slides and the fills, once the template exists in the actor's
 * Workspace and every Metric is one the actor sees. Its words are filled each time a slide is shown. */
export async function deckTemplateSeed(actor: Actor, templateId: number, fills: number[][]): Promise<{ slides: SlideBody[]; fills: number[][] } | null> {
  const t = await deckTemplate(actor, Number(templateId));
  if (!t) return null;
  await checkedFills(actor, t, fills);
  // A template keeps its widgets' View Designs: checked again as they become a deck's, as a Dashboard Template's are.
  assertWidgetDesigns(t.body.slides);
  return { slides: t.body.slides, fills };
}
