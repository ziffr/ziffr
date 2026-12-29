// What a Pack Draft keeps beside its file (spec 0073; GLOSSARY: Pack Draft, Hand-over, Status Key, Made For): where its
// publishing stands and which contents its creator last confirmed they looked at, sealed with the Workspace Key.
// Visibility: the draft's creator's alone, picked by the actor's Workspace AND the actor. The record holds a Status Key,
// so it never goes back to a browser.
import { type Actor, Forbidden, Refused } from "./actor";
import { db } from "./db";
import { statusIn, type PackDraftStatus } from "./pack-draft-status";
import { openRows, sealRow } from "./sealed-columns";

/** What of a Pack was last published, to tell the next version from. */
export type PackPublished = { id: string; version: string; parts: string[] };
/** A file given to the Marketplace's window, with the nonce its answer has to name. */
type HandedOver = { nonce: string; file: string };
/** The sealed record: the cleaned automation flows kept with the draft and the fingerprint of those whose own values the
 * creator confirmed, the Hand-over under way, the last one sent, the last published version, and the fingerprint of the
 * contents the creator ticked "I looked at these sizes" for. */
export type Publishing = { pending?: HandedOver; sent?: HandedOver & { statusKey: string; at: string }; published?: PackPublished; looked?: string; flows?: { file: string; text: string }[]; flowsConfirmed?: string };
/** The record with the state My Packs shows. */
type Kept = { publishing: Publishing; status: PackDraftStatus | null };

const ID_SHAPE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** What a draft of the actor's own keeps of its publishing. Anyone else's is Forbidden. Callers have checked that the
 * actor may have drafts. */
export async function readPublishing(actor: Actor, id: string): Promise<Kept & { rev: number }> {
  if (typeof id !== "string" || !ID_SHAPE.test(id)) throw new Forbidden();
  const { data, error } = await db().from("pack_drafts").select("id, publishing, publish_status, publish_rev")
    .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("id", id);
  if (error) throw error;
  const [row] = await openRows("pack_drafts", actor.workspaceId, data);
  if (!row) throw new Forbidden();
  const publishing = typeof row.publishing === "string" ? (JSON.parse(row.publishing) as Publishing) : {};
  return { publishing, status: statusIn(row.publish_status), rev: row.publish_rev as number };
}

/** Writes what `next` makes of what is kept, only over what it was made from: of two writes at once one is made again.
 * `next` answers null to write nothing. */
export async function keepPublishing(actor: Actor, id: string, next: (was: Kept) => Kept | null): Promise<boolean> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const was = await readPublishing(actor, id);
    const now = next(was);
    if (!now) return false;
    const row = await sealRow("pack_drafts", actor.workspaceId, { id, publishing: JSON.stringify(now.publishing), publish_status: now.status ? JSON.stringify(now.status) : null });
    const { data, error } = await db().from("pack_drafts").update({ publishing: row.publishing, publish_status: row.publish_status, publish_rev: was.rev + 1 })
      .eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("id", id).eq("publish_rev", was.rev).select("id");
    if (error) throw error;
    if (data?.length) return true;
  }
  throw new Refused("This draft was changed elsewhere at the same moment. Try again.");
}
