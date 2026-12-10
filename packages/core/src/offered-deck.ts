// What a Deck may do with Offered Metrics (GLOSSARY: Offered Metric, Offer, Deck, Slide Type, Slot; spec 0100 ticket 4, decisions 4 and 6):
// which slide types can draw one, which Slots of a Deck Template therefore refuse one, and the cap of 20 offered Metrics in a Deck.
// Pure rules and plain words; the one read that tells an offered id from an own one is `notOwn` (offered-dashboards.ts). The words name
// no Metric, no Workspace and no id.
import type { DeckDescription, SlideType } from "@ziffr/pack/deck-description";
import type { DescribedDeckTemplateFile } from "@ziffr/pack/described-deck-template";
import { Forbidden, Refused, type Actor } from "./actor";
import { offeredForDeck } from "./offered-copies";
import { notOwn } from "./offered-dashboards";
import { MAX_OFFERED_PER_DECK, OFFERED_WORDS } from "./offered-limits";
import type { Metric } from "./types";

/** The slide types that read only what an Offer carries (name, unit, period, final values, Target, Breakdown). The others (a definitions
 * slide shows a description and a Calculation Note, a bridge and a driver tree read formulas, and a gap table of a Total reads its parts)
 * refuse an offered Metric. What is already saved in a Deck is not touched by this: it only decides what is made or picked now. */
const TAKES_OFFERED: readonly SlideType[] = ["cover", "summary", "chart", "table", "review", "questions", "mosaic", "gap-table"];

/** Whether a slide of this type, with these options, can show an Offered Metric. */
export function slideTakesOffered(type: string, options?: object): boolean {
  if (!(TAKES_OFFERED as readonly string[]).includes(type)) return false;
  return !(type === "gap-table" && (options as { total?: unknown } | undefined)?.total);
}

/** Which Slots of a Deck Template (by index) refuse an Offered Metric: a Slot refuses when any slide that reads it cannot take one. A
 * template Ziffr does not list slides for (drawn in the old editor) refuses on every Slot. */
export function slotsRefusingOffered(file: DescribedDeckTemplateFile | null, slotCount: number): boolean[] {
  if (!file) return Array.from({ length: slotCount }, () => true);
  const refuses = Array.from({ length: slotCount }, () => false);
  for (const slide of file.slides) if (!slideTakesOffered(slide.type, slide.options)) for (const n of slide.slots ?? []) if (n >= 0 && n < slotCount) refuses[n] = true;
  return refuses;
}

/** The distinct offered ids a description lists (ids that are not the Workspace's own), in slide order. */
export async function offeredIdsOf(workspaceId: string, description: Pick<DeckDescription, "slides">): Promise<number[]> {
  const listed = [...new Set(description.slides.flatMap((s) => s.metrics))];
  if (!listed.length) return [];
  const foreign = new Set(await notOwn(workspaceId, listed));
  return listed.filter((id) => foreign.has(id));
}

/** The Offered Metrics a Deck Template's fills name, as Metric-shaped records to make slides from (the overlay: never stored, never
 * given to other code). The actor is a member who creates; every id must be an Offer served to them now, or nothing is made and the
 * answer is the same Forbidden as for any Metric they do not see. */
export async function offeredFillSources(actor: Actor, ids: readonly number[]): Promise<Metric[]> {
  const off = await offeredForDeck(actor, new Set(ids), "member");
  const served = off?.metrics ?? [];
  if (!ids.every((id) => served.some((m) => m.id === id))) throw new Forbidden();
  return served;
}

/** Refuses a description that gains offered Metrics beyond the cap of 20 distinct ones. A Deck that is already over it (it was saved
 * before the cap) may still be changed in other ways: only a change that adds one more is refused. */
export async function assertDeckOfferedCap(workspaceId: string, after: Pick<DeckDescription, "slides">, before?: Pick<DeckDescription, "slides">): Promise<void> {
  const now = await offeredIdsOf(workspaceId, after);
  if (now.length <= MAX_OFFERED_PER_DECK) return;
  if (before && now.length <= (await offeredIdsOf(workspaceId, before)).length) return;
  throw new Refused(`${OFFERED_WORDS.perDeck}. Pick at most ${MAX_OFFERED_PER_DECK}.`);
}
