// The Organisation as Ziffr Cloud sees it (GLOSSARY: Organisation, Ziffr Cloud; spec 0086 step 2, ticket #1961; contract in
// docs/reference/cloud-api.md, "Version 2"). Called only by the signed Cloud routes, which take the Cloud caller first: an
// Organisation Admin has no key and no route here. Answers hold an id, a name, a flag, counts, the Partner Code and Workspace ids, never a
// Workspace's name, Metric, value, note or person. Practice Workspaces (spec 0063) and the demo are not listed or counted, as in v1.
import type { CloudCaller } from "./cloud-api";
import { db } from "./db";
import { DEMO_WORKSPACE_ID } from "./team";
import { InvalidFeatureInput } from "./feature-access";

/** An Organisation's numbers for Ziffr Cloud. `workspace_ids` (at most 500, by creation) is absent in a list. */
export type CloudOrganisation = { id: string; exists: boolean; name: string | null; implicit: boolean | null; workspaces: number | null; partner_code: string | null; partner_code_noted_on: string | null; workspace_ids?: string[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** The most Workspace ids one answer lists. */
export const CLOUD_ORGANISATION_WORKSPACE_IDS_MAX = 500;

/** The Partner Codes of these Organisations, by id; most have none. */
async function partnerCodes(ids: string[]): Promise<Map<string, { code: string; on: string }>> {
  const { data, error } = await db().from("organisation_partner_codes").select("organisation_id, partner_code, noted_at").in("organisation_id", ids);
  if (error) throw new Error("The Organisations could not be read.");
  return new Map((data ?? []).map((r) => [r.organisation_id as string, { code: r.partner_code as string, on: String(r.noted_at).slice(0, 10) }]));
}

async function workspaceIds(organisationId: string, cap: number): Promise<{ ids: string[]; count: number }> {
  const { data, error, count } = await db().from("workspaces").select("id", { count: "exact" }).eq("organisation_id", organisationId).is("practice_for", null).neq("id", DEMO_WORKSPACE_ID).order("created_at").order("id").limit(cap);
  if (error) throw new Error("The Organisation could not be read.");
  // An Operations Workspace is listed like any other but not counted: it takes no place of the Workspace Allowance.
  const free = await db().from("workspaces").select("id", { count: "exact", head: true }).eq("organisation_id", organisationId).is("practice_for", null).eq("operations_workspace", true);
  if (free.error) throw new Error("The Organisation could not be read.");
  return { ids: (data ?? []).map((w) => w.id as string), count: (count ?? (data ?? []).length) - (free.count ?? 0) };
}

/** One Organisation's numbers. One this Installation does not hold, or an id that is not one, says only `exists: false`. */
export async function cloudOrganisation(_caller: CloudCaller, organisationId: string): Promise<CloudOrganisation> {
  const id = String(organisationId ?? "").toLowerCase();
  const none: CloudOrganisation = { id, exists: false, name: null, implicit: null, workspaces: null, partner_code: null, partner_code_noted_on: null };
  if (!UUID.test(id)) return none;
  const { data, error } = await db().from("organisations").select("id, name, implicit").eq("id", id).maybeSingle();
  if (error) throw new Error("The Organisation could not be read.");
  if (!data) return none;
  const [{ ids, count }, codes] = await Promise.all([workspaceIds(id, CLOUD_ORGANISATION_WORKSPACE_IDS_MAX), partnerCodes([id])]);
  return { id, exists: true, name: String(data.name).slice(0, 120), implicit: !!data.implicit, workspaces: count, partner_code: codes.get(id)?.code ?? null, partner_code_noted_on: codes.get(id)?.on ?? null, workspace_ids: ids };
}

/** A page of Organisations by id, with their Workspace counts but not their Workspace ids. */
export async function cloudOrganisations(_caller: CloudCaller, page: { after?: string | null; limit: number }): Promise<{ items: CloudOrganisation[]; next: string | null }> {
  const size = Math.min(Math.max(Math.trunc(page.limit) || 1, 1), 100);
  let q = db().from("organisations").select("id, name, implicit").order("id").limit(size + 1);
  if (page.after) {
    if (!UUID.test(page.after.toLowerCase())) throw new InvalidFeatureInput("after is an Organisation id.");
    q = q.gt("id", page.after.toLowerCase());
  }
  const { data, error } = await q;
  if (error) throw new Error("The Organisations could not be read.");
  const rows = (data ?? []).slice(0, size);
  const codes = await partnerCodes(rows.map((o) => o.id as string));
  const counts = await Promise.all(rows.map((o) => workspaceIds(o.id as string, 1).then((r) => r.count)));
  return {
    items: rows.map((o, i) => ({ id: o.id as string, exists: true, name: String(o.name).slice(0, 120), implicit: !!o.implicit, workspaces: counts[i], partner_code: codes.get(o.id as string)?.code ?? null, partner_code_noted_on: codes.get(o.id as string)?.on ?? null })),
    next: (data ?? []).length > size ? (rows[rows.length - 1].id as string) : null,
  };
}
