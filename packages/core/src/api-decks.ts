// Decks for a program or an assistant (GLOSSARY: Deck, Access Key, Audit Log; ticket #2732): which decks Ziffr made its
// key's creator may open, one of them as its file would hold it, and the note a file that leaves is recorded with.
// Read only, under the scope "decks:read". Visibility: every answer is the creator's own, cut as their download of the
// PowerPoint file is (`readDeck` with `forFile`): a slide that lists a Metric they do not see is left out whole, an
// Offered Metric is there only while its Offer reaches beyond members, and no Workspace it comes from is named.
import { assertScope, creatorOf, Forbidden, type KeyActor } from "./actor";
import { visibleDecks } from "./access";
import { auditOrRefuse } from "./audit-log";
import { db } from "./db";
import { describedDeck } from "./deck-form";
import { readDeck, type ReadDeck } from "./deck-read";
import { MADE_DECKS_ON } from "./made-decks-on";
import { track } from "./analytics";
import { workspaceToday } from "./workspace-clock";

/** How many deck files the keys and assistants of one person may be handed in a Workspace in 24 hours. */
export const DECK_FILES_PER_DAY = 20;
/** The largest deck file handed to a program: it travels inside one answer. */
export const DECK_FILE_MAX_BYTES = 5 * 1024 * 1024;

/** Thrown when the day's deck files are used up: the API answers 429 with these words. */
export class DeckFileLimit extends Error {
  constructor() {
    super(`Keys and assistants of yours were handed ${DECK_FILES_PER_DAY} deck files in the last 24 hours. Try again later, or download the deck in Ziffr.`);
  }
}

function assertReadsDecks(actor: KeyActor): void {
  assertScope(actor, "decks:read");
  // A Guest's key is refused at sign-in already (actorForSecret); said here too, so a Share never becomes a file through one.
  if (actor.role === "guest" || !MADE_DECKS_ON) throw new Forbidden();
}

/** The decks Ziffr made that the key's creator may open, by id; a deck made with the old editor has nothing to hand over. */
export async function listDecksWithKey(actor: KeyActor, opts: { after?: number | null; limit?: number } = {}) {
  assertReadsDecks(actor);
  const limit = Math.min(Math.max(Math.trunc(opts.limit ?? 50) || 50, 1), 100);
  const seen = await visibleDecks(actor.workspaceId, actor.personId);
  if (!seen.length) return { items: [], next: null };
  const { data, error } = await db().from("decks").select("id, document, made").eq("workspace_id", actor.workspaceId).in("id", seen.map((d) => d.id));
  if (error) throw new Error("The decks could not be read. Try again in a moment.");
  const made = new Set((data ?? []).filter((r) => describedDeck(r.document, r.made)).map((r) => r.id as number));
  const all = seen.filter((d) => made.has(d.id) && (opts.after == null || d.id > opts.after)).sort((a, b) => a.id - b.id);
  const items = all.slice(0, limit).map((d) => ({ id: d.id, name: d.name, updatedAt: d.updated_at, path: `/decks/${d.id}` }));
  return { items, next: all.length > limit ? items[items.length - 1].id : null };
}

/** One deck as its creator's own file would be made from it, and the Workspace's day. Forbidden without a role on the deck,
 * Refused for a deck made with the old editor. */
export async function readDeckWithKey(actor: KeyActor, id: number): Promise<{ read: ReadDeck; today: string }> {
  assertReadsDecks(actor);
  const read = await readDeck(creatorOf(actor), id, { forFile: true });
  return { read, today: await workspaceToday(actor.workspaceId) };
}

/** Refuses when the day's files are used up: asked before a file is made, and again by the note. */
export async function assertDeckFileRoom(actor: KeyActor): Promise<void> {
  assertReadsDecks(actor);
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count, error } = await db().from("audit_events").select("id", { count: "exact", head: true })
    .eq("workspace_id", actor.workspaceId).eq("kind", "export.deck").eq("actor_id", actor.personId).not("access_key_id", "is", null).gte("at", since);
  // Fails closed: a day that cannot be counted hands out nothing.
  if (error) throw new Error("The day's deck files could not be counted. Try again in a moment.");
  if ((count ?? 0) >= DECK_FILES_PER_DAY) throw new DeckFileLimit();
}

/** Records that a deck file is handed to this key, naming the key, as an export is. Called before the file is sent: when
 * it cannot be recorded, it is not sent. */
export async function recordDeckFileWithKey(actor: KeyActor, deck: { id: number; name: string }): Promise<void> {
  await assertDeckFileRoom(actor);
  const person = creatorOf(actor);
  await auditOrRefuse(person, { kind: "export.deck", object: { type: "deck", id: deck.id, name: deck.name }, details: { format: "pptx" }, accessKeyId: Number(actor.key.id) });
  track(person, "deck_exported", { format: "pptx" });
}
