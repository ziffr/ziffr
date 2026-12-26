// Kit Connections (GLOSSARY: Kit Connection, Kit Code, Partner Kit): a client Workspace adds a partner's Workspace by its Kit
// Code. Visibility: a connection is no membership. Each side learns the other Workspace's name and the offers between them;
// the partner also which version of its accepted kits the client has and which of their items differ (versions.ts). Nothing else. The partner side needs the partner features; the client side only an Owner or Admin, and ending needs no plan.
import { randomInt } from "node:crypto";
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { audit, recordAudit } from "@ziffr/core/audit-log";
import { db } from "@ziffr/core/db";
import { assertPartnerFeatures, FeatureUnavailable } from "@ziffr/core/feature-access";
import { assertNotMadeUp } from "@ziffr/core/made-up-person";
import { assertManages } from "@ziffr/core/packs";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** The most partners one Workspace may add, and the most clients one partner Workspace may have. */
const MAX_PARTNERS = 20;
const MAX_CLIENTS = 500;

/** The Kit Code a client types to add this Workspace as its partner, made when first asked for. */
export async function kitCode(actor: Actor): Promise<string> {
  assertManages(actor);
  await assertPartnerFeatures(actor);
  const read = () => db().from("kit_codes").select("code").eq("workspace_id", actor.workspaceId).maybeSingle();
  const had = await read();
  if (had.error) throw new Error("The Kit Code could not be read.");
  if (had.data) return had.data.code as string;
  const code = Array.from({ length: 16 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  const made = await db().from("kit_codes").insert({ workspace_id: actor.workspaceId, code });
  // Another request made it first: theirs stands.
  if (made.error && made.error.code !== "23505") throw new Error("The Kit Code could not be made.");
  const now = await read();
  if (now.error || !now.data) throw new Error("The Kit Code could not be read.");
  return now.data.code as string;
}

/** Stops the current Kit Code working; connections made with it stay. The next `kitCode` is a new one. */
export async function dropKitCode(actor: Actor): Promise<void> {
  assertManages(actor);
  const { error } = await db().from("kit_codes").delete().eq("workspace_id", actor.workspaceId);
  if (error) throw new Error("The Kit Code could not be removed.");
}

/** Refuses with `otherwise` unless the partner's Workspace still has the partner features, so a client learns nothing about
 * its plan. Reads Feature Access only, nothing the partner holds. */
export async function assertStillPartner(actor: Actor, partnerWorkspaceId: string, otherwise: Error): Promise<void> {
  try {
    await assertPartnerFeatures({ ...actor, workspaceId: partnerWorkspaceId });
  } catch (e) {
    throw e instanceof FeatureUnavailable ? otherwise : e;
  }
}

/** A client's Owner or Admin adds a partner by its Kit Code, which lets that partner offer Starter Kits here. */
export async function addKitConnection(actor: Actor, code: unknown): Promise<{ id: string; partner: string }> {
  assertManages(actor);
  await assertNotMadeUp(actor, "add a partner");
  const clean = typeof code === "string" && code.length <= 60 ? code.toUpperCase().replace(/[\s-]/g, "") : "";
  const unknown = new Forbidden("No partner has that code.");
  if (!/^[A-HJ-NP-Z2-9]{16}$/.test(clean)) throw unknown;
  const found = await db().from("kit_codes").select("workspace_id, workspaces(name)").eq("code", clean).maybeSingle();
  if (found.error) throw new Error("The partner could not be added.");
  if (!found.data || found.data.workspace_id === actor.workspaceId) throw unknown;
  const partnerId = found.data.workspace_id as string;
  await assertStillPartner(actor, partnerId, unknown);
  const [mine, theirs] = await Promise.all([
    db().from("kit_connections").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId),
    db().from("kit_connections").select("id", { count: "exact", head: true }).eq("partner_workspace_id", partnerId),
  ]);
  if (mine.error || theirs.error) throw new Error("The partner could not be added.");
  if ((mine.count ?? 0) >= MAX_PARTNERS || (theirs.count ?? 0) >= MAX_CLIENTS) throw new Forbidden("No more partner connections can be added.");
  const made = await db().from("kit_connections").insert({ workspace_id: actor.workspaceId, partner_workspace_id: partnerId, added_by: actor.personId }).select("id").single();
  if (made.error?.code === "23505") throw new Forbidden("That partner is added already.");
  if (made.error?.code === "ZF4P2") throw new Forbidden("A Practice or Showcase Workspace adds no partner.");
  if (made.error) throw new Error("The partner could not be added.");
  const partner = (found.data.workspaces as unknown as { name: string }).name;
  await audit(actor, { kind: "kit_connection.added", object: { type: "workspace", id: partnerId, name: partner } });
  return { id: made.data.id as string, partner };
}

/** The partners this Workspace has added. */
export async function listKitConnections(actor: Actor): Promise<{ id: string; partner: string; addedAt: string }[]> {
  assertManages(actor);
  const { data, error } = await db().from("kit_connections").select("id, added_at, partner:workspaces!kit_connections_partner_workspace_id_fkey(name)").eq("workspace_id", actor.workspaceId).order("added_at");
  if (error) throw new Error("The partners could not be read.");
  return (data ?? []).map((r) => ({ id: r.id as string, partner: (r.partner as unknown as { name: string }).name, addedAt: r.added_at as string }));
}

/** Ends a connection, from either side: its offers go with it; what was installed stays with the client. */
export async function endKitConnection(actor: Actor, connectionId: unknown): Promise<void> {
  assertManages(actor);
  const id = uuid(connectionId);
  const { data, error } = await db().from("kit_connections").select("workspace_id, partner_workspace_id, client:workspaces!kit_connections_workspace_id_fkey(name), partner:workspaces!kit_connections_partner_workspace_id_fkey(name)").eq("id", id).maybeSingle();
  if (error) throw new Error("The connection could not be read.");
  const isClient = data?.workspace_id === actor.workspaceId;
  if (!data || (!isClient && data.partner_workspace_id !== actor.workspaceId)) throw new Forbidden();
  const gone = await db().from("kit_connections").delete().eq("id", id);
  if (gone.error) throw new Error("The connection could not be ended.");
  const other = (isClient ? data.partner : data.client) as unknown as { name: string };
  await audit(actor, { kind: "kit_connection.ended", object: { type: "workspace", id: (isClient ? data.partner_workspace_id : data.workspace_id) as string, name: other.name } });
  // The client's log says so too, naming the partner's Workspace and nobody in it.
  if (!isClient) await recordAudit(data.workspace_id as string, null, { kind: "kit_connection.ended_by_partner", object: { type: "workspace", id: data.partner_workspace_id as string, name: (data.partner as unknown as { name: string }).name } });
}

/** An id from a browser, or Forbidden. */
export function uuid(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new Forbidden();
  return value;
}
