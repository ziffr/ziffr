// Which decks a Widget or a Snapshot can be added to (ticket #1; GLOSSARY: Widget, Snapshot, Deck, Share): the decks
// Ziffr makes that the person may change. Security: only the owner's and Editor's decks are listed, never to a Guest,
// and only their ids and names leave. The slide is written, with every check again, by deck-write.ts.
import { db } from "./db";
import { can, type Actor } from "./actor";
import { visibleDecks } from "./access";
import { describedDeck } from "./deck-form";

/** A deck a person may add to: a widget or each part of a Snapshot becomes a new slide at its end. */
export type DeckTarget = { id: number; name: string };

/** Most decks offered, the most recently changed first: each is read in full to tell which Ziffr makes. */
const MAX_DECKS = 30;

/** The decks the actor may add to: their own and those shared with them as Editor, newest first. A deck made with the
 * old editor takes nothing, as does a description Ziffr cannot read. Nothing for a Guest, who changes no deck. */
export async function deckTargets(actor: Actor): Promise<DeckTarget[]> {
  if (!can(actor, "create")) return [];
  const editable = (await visibleDecks(actor.workspaceId, actor.personId)).filter((d) => !d.archived_at && (d.role === "owner" || d.role === "editor")).slice(0, MAX_DECKS);
  if (!editable.length) return [];
  const { data } = await db().from("decks").select("id, document, made").eq("workspace_id", actor.workspaceId).in("id", editable.map((d) => d.id));
  const made = new Set((data ?? []).filter((d) => describedDeck(d.document, d.made)).map((d) => d.id as number));
  return editable.filter((d) => made.has(d.id)).map((d) => ({ id: d.id, name: d.name }));
}
