// Who has which version (GLOSSARY: Partner Library, Partner Kit, Kit Connection; spec 0005): for a partner, which connected
// clients have which of its Starter Kits, in which version, and which of the kit's items they changed or removed.
// Visibility: install facts only. A client shows as its Workspace's name; only Starter Kits that came over a live Kit
// Connection with the acting Workspace are listed; item names are the kit's own, as offered, never a name read from the
// client's Workspace; no number, value or content of the client's is read into the answer.
import { allRows, mustRead } from "@ziffr/core/workspace-data";
import { type Actor } from "@ziffr/core/actor";
import { db } from "@ziffr/core/db";
import { assertPartnerFeatures } from "@ziffr/core/feature-access";
import { changedKitItems } from "@ziffr/core/pack-updates";
import { assertManages } from "@ziffr/core/packs";

/** How many installs are compared at once. */
const AT_ONCE = 8;

/** One item of a kit a client changed or removed: its kind and name in the kit, null for an offer made before names were kept. */
export type ChangedItem = { kind: string | null; name: string | null; removed: boolean };
/** One client's install of a kit. */
export type ClientVersion = { connectionId: string; client: string; version: string; changed: ChangedItem[] };
/** One kit and the clients that have it. */
export type KitInUse = { packId: string; name: string; clients: ClientVersion[] };

/** The partner's kits that are installed at clients, by name, each with its clients by name (Owners and Admins, partner features). */
export async function listKitVersions(actor: Actor): Promise<KitInUse[]> {
  assertManages(actor);
  await assertPartnerFeatures(actor);
  const UNREAD = "The clients could not be read.";
  const found = await allRows((from, to) => mustRead(db().from("kit_connections").select("id, workspace_id, client:workspaces!kit_connections_workspace_id_fkey(name)").eq("partner_workspace_id", actor.workspaceId).order("id").range(from, to), UNREAD));
  const clients = new Map(found.map((c) => [c.id as string, (c.client as unknown as { name: string }).name]));
  const ids = [...clients.keys()];
  // In groups, so that many clients do not make one query too long; each read whole, page by page.
  const groups = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, i * 100 + 100));
  const read = await Promise.all(groups.map((some) => Promise.all([
    allRows((from, to) => mustRead(db().from("pack_installs").select("id, pack_id, version, kit_connection_id").in("kit_connection_id", some).order("id").range(from, to), UNREAD)),
    allRows((from, to) => mustRead(db().from("kit_offers").select("connection_id, pack_id, version, name, item_names").in("connection_id", some).eq("state", "accepted").order("decided_at").order("id").range(from, to), UNREAD)),
  ])));
  const rows = read.flatMap(([installs]) => installs);
  // The last accepted offer of a kit's version over a connection wins: it is what was installed.
  const at = (connection: unknown, pack: unknown, version: unknown) => JSON.stringify([connection, pack, version]);
  const offered = new Map(read.flatMap(([, offers]) => offers).map((o) => [at(o.connection_id, o.pack_id, o.version), o]));
  const kits = new Map<string, KitInUse>();
  for (let i = 0; i < rows.length; i += AT_ONCE) {
    await Promise.all(rows.slice(i, i + AT_ONCE).map(async (r) => {
      const offer = offered.get(at(r.kit_connection_id, r.pack_id, r.version));
      const names = new Map(Object.entries((offer?.item_names ?? {}) as Record<string, { kind: string; name: string }>));
      // A look past the Workspace's cap is never installed, so a missing look does not say the client removed it.
      const items = (await changedKitItems(actor, Number(r.id))).filter((c) => !(c.removed && names.get(c.key)?.kind === "look"));
      const changed = items.map((c) => ({ kind: names.get(c.key)?.kind ?? null, name: names.get(c.key)?.name ?? null, removed: c.removed }));
      const packId = r.pack_id as string;
      const kit = kits.get(packId) ?? { packId, name: (offer?.name as string | undefined) ?? packId, clients: [] };
      kit.clients.push({ connectionId: r.kit_connection_id as string, client: clients.get(r.kit_connection_id as string)!, version: r.version as string, changed: changed.sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "")) });
      kits.set(packId, kit);
    }));
  }
  for (const k of kits.values()) k.clients.sort((a, b) => a.client.localeCompare(b.client));
  return [...kits.values()].sort((a, b) => a.name.localeCompare(b.name));
}
