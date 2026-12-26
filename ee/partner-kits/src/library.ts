// The Partner Library (GLOSSARY: Partner Library, Partner Kit): the Starter Kit files a partner keeps in its own Workspace,
// every version as added, and applying one to a connected client. Visibility: everything here is the partner's own and is read
// by its Workspace alone; a client gets a file only as a Kit Offer. Nothing here reads anything of a client's Workspace.
import { Forbidden, type Actor } from "@ziffr/core/actor";
import { audit } from "@ziffr/core/audit-log";
import { db } from "@ziffr/core/db";
import { assertPartnerFeatures, FeatureUnavailable } from "@ziffr/core/feature-access";
import { assertManages, readPackFile } from "@ziffr/core/packs";
import { uuid } from "./connections";
import { checkedFlows, flowTexts, shownFlows, type ShownFlow, type StoredFlow } from "./flow-files";
import { offerKit, type KitOfferFacts } from "./offers";

/** The most kits one library holds, and the most versions one kit keeps. */
const MAX_KITS = 50;
const MAX_VERSIONS = 30;
/** The most bytes of files one library stores. */
const MAX_BYTES = 100 * 1024 * 1024;

/** One version of a kit, as listed: never its file, and of its flows what they are and do. */
export type LibraryVersion = { id: string; version: string; addedAt: string; flows: ShownFlow[] };
/** One kit of the library, its versions newest first. */
export type LibraryKit = { id: string; packId: string; name: string; versions: LibraryVersion[] };

/** Whether this Workspace has the partner features, for showing the library at all. The operations check again. */
export async function hasPartnerFeatures(actor: Actor): Promise<boolean> {
  try {
    await assertPartnerFeatures(actor);
    return true;
  } catch (e) {
    if (e instanceof FeatureUnavailable) return false;
    throw e;
  }
}

/** Adds a Starter Kit file to the library: a new kit, or a new version of one. A version once added never changes. */
export async function addKitVersion(actor: Actor, text: unknown, flowsInput?: unknown): Promise<{ kitId: string; name: string; version: string }> {
  assertManages(actor);
  await assertPartnerFeatures(actor);
  const file = typeof text === "string" ? text : "";
  const read = await readPackFile(actor, file);
  if (!read.ok) throw new Error(`The Starter Kit cannot be added: ${read.problems[0].path ? `${read.problems[0].path} ` : ""}${read.problems[0].message}`);
  const { id: packId, name, version } = read.preview.manifest;
  if (packId.startsWith("ziffr/")) throw new Forbidden("A Starter Kit whose id starts with ziffr/ cannot be added.");
  const flows = await checkedFlows(file, flowsInput);
  // One step in the database, under the Workspace's lock: the limits and the new kit and version stand or fall together.
  const added = await db().rpc("partner_kit_add", {
    p_workspace: actor.workspaceId, p_pack: packId, p_name: name, p_version: version, p_file: file, p_person: actor.personId,
    p_max_kits: MAX_KITS, p_max_versions: MAX_VERSIONS, p_max_bytes: MAX_BYTES, p_flows: flows,
  });
  if (added.error?.code === "ZF4P2") throw new Forbidden("A Practice or Showcase Workspace keeps no library.");
  if (added.error) throw new Error("The Starter Kit could not be added.");
  const done = added.data as { kit: string } | { refused: "exists" | "kits" | "versions" | "bytes" };
  if ("refused" in done) {
    throw new Forbidden({
      exists: `Version ${version} is in the library already. A changed Starter Kit needs a new version number.`,
      kits: `A library holds at most ${MAX_KITS} Starter Kits.`,
      versions: `A library keeps at most ${MAX_VERSIONS} versions of a Starter Kit. Remove an old one first.`,
      bytes: `A library holds at most ${MAX_BYTES / 1024 / 1024} MB of Starter Kit files. Remove an old version first.`,
    }[done.refused]);
  }
  const kitId = done.kit;
  await audit(actor, { kind: "partner_kit.added", object: { type: "pack", id: kitId, name }, details: { pack: packId, version } });
  return { kitId, name, version };
}

/** The library's kits by name, each with its versions. `kept` skips the partner features check: what is left stays listed, so it can be taken down. */
export async function listKitLibrary(actor: Actor, { kept = false }: { kept?: boolean } = {}): Promise<LibraryKit[]> {
  assertManages(actor);
  if (!kept) await assertPartnerFeatures(actor);
  // A kit without a version offers nothing and is left out.
  const { data, error } = await db().from("partner_kits").select("id, pack_id, name, partner_kit_versions!inner(id, version, added_at, flows)").eq("workspace_id", actor.workspaceId).order("name");
  if (error) throw new Error("The library could not be read.");
  return (data ?? []).map((k) => ({
    id: k.id as string,
    packId: k.pack_id as string,
    name: k.name as string,
    versions: (k.partner_kit_versions as { id: string; version: string; added_at: string; flows: StoredFlow[] | null }[])
      .map((v) => ({ id: v.id, version: v.version, addedAt: v.added_at, flows: shownFlows(v.flows) })).sort((a, b) => b.addedAt.localeCompare(a.addedAt)),
  }));
}

/** What a partner's Workspace still has out: whether there is anything to take down, and whether a Kit Code works. Never the code. */
export async function keptLibrary(actor: Actor): Promise<{ any: boolean; code: boolean }> {
  assertManages(actor);
  const count = (table: string, column: string) => db().from(table).select("*", { count: "exact", head: true }).eq(column, actor.workspaceId);
  const [kits, clients, codes, remote] = await Promise.all([count("partner_kits", "workspace_id"), count("kit_connections", "partner_workspace_id"), count("kit_codes", "workspace_id"), count("partner_remote_clients", "workspace_id")]);
  if (kits.error || clients.error || codes.error || remote.error) throw new Error("The library could not be read.");
  return { any: Boolean(kits.count || clients.count || codes.count || remote.count), code: Boolean(codes.count) };
}

/** Removes one version; the kit goes with its last one. Offers sent already stand. Needs no partner features: it is the partner's own. */
export async function removeKitVersion(actor: Actor, versionId: unknown): Promise<void> {
  assertManages(actor);
  const { data, error } = await db().rpc("partner_kit_remove", { p_workspace: actor.workspaceId, p_version: uuid(versionId) });
  if (error) throw new Error("The version could not be removed.");
  if (!data) throw new Forbidden();
  const { kit: kitId, name, pack, version } = data as { kit: string; name: string; pack: string; version: string };
  await audit(actor, { kind: "partner_kit.removed", object: { type: "pack", id: kitId, name }, details: { pack, version } });
}

/** Applies a version of the library to one connected client: sends it as a Kit Offer, which the client previews and accepts. */
export async function applyKit(actor: Actor, versionId: unknown, connectionId: unknown): Promise<KitOfferFacts> {
  assertManages(actor);
  await assertPartnerFeatures(actor);
  // Only a version of the acting Workspace's own library.
  const found = await db().from("partner_kit_versions").select("file, flows").eq("id", uuid(versionId)).eq("workspace_id", actor.workspaceId).maybeSingle();
  if (found.error) throw new Error("The library could not be read.");
  if (!found.data) throw new Forbidden();
  return offerKit(actor, connectionId, found.data.file, flowTexts(found.data.flows as StoredFlow[] | null));
}
