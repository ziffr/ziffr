// Changing decks for a program or an assistant (GLOSSARY: Deck, Deck Description, Access Key; spec 0142): make a deck Ziffr
// makes, change it and delete it, under the scope "decks:write", through the functions the screens use, as the key's creator.
// Visibility: a change to a deck that others can see (shared, invited to, on a View Link, or waiting in a Deck Mail) shows to
// them, so it is refused to an assistant and needs "shares:write" from a program, as sharing does. A deck made here belongs to
// the creator alone and holds only Metrics they see.
// "decks:write" reads nothing by itself: what a call copies or answers also needs the scope that reads it. A deck a key makes
// or changes is marked, and no key mails a marked deck (deck-mails.ts).
import type { SectionSlideOptions } from "@ziffr/pack/deck-description";
import { visibleToPrograms } from "./access";
import { assertScope, creatorOf, Forbidden, Refused, type Actor, type KeyActor } from "./actor";
import { isAssistants, type AppearanceCall } from "./api-appearance";
import { auditedAsActor } from "./audit-log";
import { db } from "./db";
import { describedDeck } from "./deck-form";
import { NOT_A_MADE_DECK } from "./deck-read";
import { addSnapshotToMadeDeck, addWidgetToMadeDeck, makeDeckAgain, makeDeckFromDashboard, makeDeckFromTemplate, makeDeckFromWidget, makeMadeDeckFromSnapshot, saveMadeDeck, writableDeck, clearDeckAnswers, removeMadeDeckSlide } from "./deck-write";
import { deckRole, deleteDeck, renameDeck, setDeckFontSet, setDeckFooter, setDeckTheme } from "./decks";
import { MADE_DECKS_ON } from "./made-decks-on";
import { getMetrics } from "./workspace-data";
import { withVersionNote } from "./versions";

/** What a deck is made from. */
export type NewDeck =
  | { from: "dashboard"; dashboard_id: number; name?: string; leave_out?: unknown }
  | { from: "widget"; widget_id: number }
  | { from: "snapshot"; snapshot_id: number; leave_out?: unknown }
  | { from: "deck"; deck_id: number }
  | { from: "template"; template_id: number; name?: string; fills: string[][] };

/** One change to a deck: the parts of one call that are kept together. */
export type DeckPatch = {
  name?: string;
  theme_id?: number | null;
  font_set?: string | null;
  footer?: string | null;
  design?: unknown;
  emphasis?: unknown;
  slides?: unknown;
  add_widget_id?: number;
  add_snapshot_id?: number;
  /** Says yes to showing new numbers to the people a shared deck is shown to (programs with shares:write only). */
  /** The id of a slide to take off the deck, from deckDefinitionWithKey. */
  remove_slide_id?: string;
  /** Empties the answers on every slide the creator is sent; the questions stay. */
  clear_answers?: true;
  confirm_reveal?: boolean;
};

const PATCH_KINDS: (keyof DeckPatch)[][] = [["name"], ["theme_id"], ["font_set"], ["footer"], ["design", "emphasis", "slides"], ["add_widget_id"], ["add_snapshot_id"], ["remove_slide_id"], ["clear_answers"]];

function creatorFor(actor: KeyActor): Actor {
  assertScope(actor, "decks:write");
  if (actor.role === "guest" || !MADE_DECKS_ON) throw new Forbidden();
  return creatorOf(actor);
}

/** Whether anyone but the person can see the deck, or is about to. */
async function shownToOthers(person: Actor, id: number): Promise<boolean> {
  const ws = person.workspaceId;
  if ((await deckRole(person, id)) !== "owner") return true;
  const about = (table: "shares" | "invitation_shares" | "view_links") => db().from(table).select("object_id", { count: "exact", head: true }).eq("workspace_id", ws).eq("object_type", "deck").eq("object_id", id);
  const found = await Promise.all([
    about("shares"),
    about("invitation_shares"),
    about("view_links").is("revoked_at", null),
    db().from("deck_mails").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("deck_id", id).in("status", ["open", "sending"]),
  ]);
  // Fails closed: what cannot be counted is taken to be shown.
  return found.some((r) => r.error || r.count !== 0);
}

/** The deck is one Ziffr made and the creator owns or edits it, and the key may change what others see of it. Answers whether others see it. */
async function assertMayChange(actor: KeyActor, person: Actor, id: number, call: AppearanceCall): Promise<boolean> {
  const role = Number.isSafeInteger(id) ? await deckRole(person, id) : null;
  if (role !== "owner" && role !== "editor") throw new Forbidden();
  const { data } = await db().from("decks").select("document, made").eq("id", id).eq("workspace_id", person.workspaceId).maybeSingle();
  if (!describedDeck(data?.document, data?.made)) throw new Refused(NOT_A_MADE_DECK);
  if (!(await shownToOthers(person, id))) return false;
  if (await isAssistants(actor, call)) throw new Refused("Other people can see this deck, so an assistant does not change or delete it. Do that in Ziffr.");
  assertScope(actor, "shares:write");
  return true;
}

/** The Metrics a program may read as the creator: slugs are looked up and written from these alone. */
async function programMetrics(person: Actor) {
  const metrics = await getMetrics(person.workspaceId);
  const seen = await visibleToPrograms(person.workspaceId, person.personId, metrics);
  return metrics.filter((m) => seen.has(m.id));
}

/** Makes a deck, owned by the key's creator alone. Answers its id and, for a template, what Ziffr says of slides it left out. */
export async function createDeckWithKey(actor: KeyActor, input: NewDeck): Promise<{ id: number; notes?: unknown[] }> {
  const person = creatorFor(actor);
  // What the new deck copies must be something the key may read.
  assertScope(actor, input.from === "template" || input.from === "deck" ? "metrics:read" : "dashboards:read");
  return auditedAsActor(actor, async () => {
    if (input.from === "dashboard") return { id: await makeDeckFromDashboard(person, input.dashboard_id, { name: input.name, leaveOut: input.leave_out }) };
    if (input.from === "widget") return { id: await makeDeckFromWidget(person, input.widget_id) };
    if (input.from === "snapshot") return { id: await makeMadeDeckFromSnapshot(person, input.snapshot_id, { leaveOut: input.leave_out }) };
    if (input.from === "deck") return { id: await makeDeckAgain(person, input.deck_id) };
    const metrics = await programMetrics(person);
    // A slug that is not one becomes an id nothing has: refused like a Metric the creator does not see.
    const fills = input.fills.map((f) => f.map((slug) => metrics.find((m) => m.slug === slug)?.id ?? -1));
    return makeDeckFromTemplate(person, { template: input.template_id, name: input.name, fills });
  });
}

/** Changes a deck: one kind of change a call, so a refused one leaves nothing half done. */
export async function changeDeckWithKey(actor: KeyActor, id: number, patch: DeckPatch, call: AppearanceCall = {}): Promise<{ id: number }> {
  const person = creatorFor(actor);
  const given = PATCH_KINDS.filter((keys) => keys.some((k) => patch[k] !== undefined));
  if (given.length !== 1) throw new Refused("Change one thing a call: the name, the Theme, the font set, the footer, the slides and design, a Widget to add, a Snapshot to add, a slide to remove, or clearing the answers.");
  if (patch.add_widget_id !== undefined || patch.add_snapshot_id !== undefined) assertScope(actor, "dashboards:read");
  // The notes column puts Value Notes on the slide.
  if (Array.isArray(patch.slides) && patch.slides.some((s) => (s as { notes?: unknown } | null)?.notes)) assertScope(actor, "metrics:read");
  const shown = await assertMayChange(actor, person, id, call);
  // Only a program that may share says yes for the people who would newly see a number.
  const confirmReveal = shown && patch.confirm_reveal === true;
  await auditedAsActor(actor, () => withVersionNote("Changed through the API", async () => {
    if (patch.name !== undefined) await renameDeck(person, id, patch.name);
    else if (patch.theme_id !== undefined) await setDeckTheme(person, id, patch.theme_id);
    else if (patch.font_set !== undefined) await setDeckFontSet(person, id, patch.font_set);
    else if (patch.footer !== undefined) await setDeckFooter(person, id, patch.footer);
    else if (patch.add_widget_id !== undefined) await addWidgetToMadeDeck(person, id, patch.add_widget_id, { confirmReveal });
    else if (patch.add_snapshot_id !== undefined) await addSnapshotToMadeDeck(person, id, patch.add_snapshot_id);
    else if (patch.remove_slide_id !== undefined) await removeMadeDeckSlide(person, id, patch.remove_slide_id);
    else if (patch.clear_answers !== undefined) await clearDeckAnswers(person, id);
    else {
      const change = { design: patch.design, emphasis: patch.emphasis, slides: patch.slides };
      await saveMadeDeck(person, id, Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined)), { confirmReveal });
    }
  }));
  return { id };
}

/** Deletes a deck the creator owns, which ends its View Links. */
export async function deleteDeckWithKey(actor: KeyActor, id: number, call: AppearanceCall = {}): Promise<void> {
  const person = creatorFor(actor);
  await assertMayChange(actor, person, id, call);
  if ((await deckRole(person, id)) !== "owner") throw new Forbidden("Only a deck's owner deletes it.");
  await auditedAsActor(actor, () => deleteDeck(person, id));
}

/** A slide's options with the Metrics of a Section's cards and line named by slug, as everywhere else, never by id. */
function optionsBySlug(options: unknown, slugs: Map<number, string>): Record<string, unknown> {
  const { cards, line, ...rest } = options as SectionSlideOptions & Record<string, unknown>;
  const named = <T extends { metrics?: number[] }>(part: T) => (part.metrics ? { ...part, metrics: part.metrics.flatMap((m) => slugs.get(m) ?? []) } : part);
  return { ...rest, ...(cards ? { cards: cards.map(named) } : {}), ...(line ? { line: named(line) } : {}) };
}

/** A deck as its change calls name it: the design and each slide's id, type, Metrics (slugs), headline, answers and whether it is hidden. Only slides the creator is sent. */
export async function deckDefinitionWithKey(actor: KeyActor, id: number) {
  const person = creatorFor(actor);
  assertScope(actor, "decks:read");
  const { description, sees } = await writableDeck(person, id);
  const slugs = new Map((await programMetrics(person)).map((m) => [m.id, m.slug]));
  return {
    id,
    design: description.design,
    emphasis: description.emphasis,
    slides: description.slides.filter(sees).map((s) => ({ id: s.id, type: s.type, hidden: s.hidden, headline: s.headline, answers: s.answers.map((a) => ({ question: a.question, text: a.text })), options: optionsBySlug(s.options, slugs), metrics: s.type === "snapshot" ? [] : s.metrics.flatMap((m) => slugs.get(m) ?? []) })),
  };
}
