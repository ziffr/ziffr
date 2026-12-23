// Promotion (spec 0136): what was last promoted between two Workspaces, kept as one hash per field, so that a preview
// knows which side changed since. It holds no definition. Internal to the package; applying a Promotion writes it.
import { createHash } from "node:crypto";
import { db } from "@ziffr/core/db";
import { workspaceCipher } from "@ziffr/core/workspace-keys";
import type { PromotionKind } from "./kinds";
import { canonical } from "./refs";

/** The hashes of one pair of Workspaces: the same in both directions. */
export type Bases = {
  hash: (value: unknown) => string;
  /** Per "kind:lineage", the hash of each field as last promoted. */
  last: Map<string, Record<string, string>>;
};

const ordered = (one: string, other: string): [string, string] => (one < other ? [one, other] : [other, one]);

/** A keyed hash where the Workspace seals, so a stored hash of a short number cannot be tried out. */
async function hasher(workspaceId: string): Promise<(value: unknown) => string> {
  const cipher = await workspaceCipher(workspaceId);
  // Hashed exactly first: the blind index reads words alike whatever their case and spaces, and a change of either counts.
  return (value) => {
    const exact = createHash("sha256").update(canonical(value)).digest("hex");
    return cipher.blindIndex("promotion_bases.fields", exact) ?? exact;
  };
}

/** What was last promoted between the two. */
export async function readBases(one: string, other: string): Promise<Bases> {
  const [a, b] = ordered(one, other);
  const [hash, rows] = await Promise.all([
    hasher(a),
    db().from("promotion_bases").select("kind, lineage_id, fields").eq("workspace_a", a).eq("workspace_b", b).throwOnError(),
  ]);
  return { hash, last: new Map((rows.data ?? []).map((r) => [`${r.kind}:${r.lineage_id}`, r.fields as Record<string, string>])) };
}

/** Writes the fields of parts as now promoted between the two Workspaces. */
export async function writeBases(one: string, other: string, entries: { kind: PromotionKind; lineage: string; fields: Record<string, unknown> }[]): Promise<void> {
  if (!entries.length) return;
  const [a, b] = ordered(one, other);
  const hash = await hasher(a);
  await db().from("promotion_bases").upsert(entries.map((e) => ({
    workspace_a: a, workspace_b: b, kind: e.kind, lineage_id: e.lineage, promoted_at: new Date().toISOString(),
    fields: Object.fromEntries(Object.entries(e.fields).map(([k, v]) => [k, hash(v)])),
  }))).throwOnError();
}

/** Forgets what was promoted of one part, when its pair is undone. */
export async function dropBase(one: string, other: string, kind: PromotionKind, lineage: string): Promise<void> {
  const [a, b] = ordered(one, other);
  await db().from("promotion_bases").delete().eq("workspace_a", a).eq("workspace_b", b).eq("kind", kind).eq("lineage_id", lineage).throwOnError();
}
