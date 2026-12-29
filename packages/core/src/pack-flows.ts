// The automation flows of a Starter Kit installed from the Marketplace (spec 0142, #3823; GLOSSARY: Starter Kit,
// Marketplace): accepted with the install and kept for the Workspace, to read and download later.
// Security: the flows come from outside. They were held to the signed file's hashes and the kit checks before this, and
// every read and write is held to the acting Workspace. Ziffr runs none of them and gives none a credential.
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { assertManages } from "./packs";
import { checkSolutionOrPack } from "./pack";
import type { StoredFlow } from "./kit-flow-files";

/** Refuses an install or update that brings flows unless the person said yes to exactly these: `accepted` is each shown
 * flow's file and hash, so that other flows fetched after the preview are not accepted with it. */
export function assertFlowsAccepted(flows: StoredFlow[], accepted: unknown): void {
  if (flows.length && accepted !== flows.map((f) => `${f.file}:${f.hash}`).join(" ")) throw new Forbidden("This Starter Kit's flows are not confirmed, or are not the ones you looked at. Look at them again and confirm them to add it.");
}

/** Keeps the accepted flows of the Starter Kit in `file` for the actor's Workspace, or forgets the earlier ones when the
 * version brings none. */
export async function keepPackFlows(actor: Actor, file: string, flows: StoredFlow[], installId: number | null): Promise<void> {
  assertManages(actor);
  const res = checkSolutionOrPack(file);
  if (!res.ok) return;
  const { id, name, version } = res.pack;
  const done = flows.length
    ? await db().from("pack_flows").upsert({ workspace_id: actor.workspaceId, pack_id: id, install_id: installId, name, version, flows, added_at: new Date().toISOString() }, { onConflict: "workspace_id,pack_id" })
    : await db().from("pack_flows").delete().eq("workspace_id", actor.workspaceId).eq("pack_id", id);
  if (done.error) throw new Error("The Starter Kit is added, but its flows could not be kept. Add it again to get them.");
}

/** Forgets the flows the Marketplace brought for this kit, once another way (a file, a Kit Offer) decides what is
 * installed: the old ones would otherwise be shown in place of the newer accepted ones. */
export async function forgetPackFlows(actor: Actor, packId: string): Promise<void> {
  assertManages(actor);
  const { error } = await db().from("pack_flows").delete().eq("workspace_id", actor.workspaceId).eq("pack_id", packId);
  if (error) throw new Error("The Starter Kit is added, but its earlier flows could not be removed. Add it again.");
}
