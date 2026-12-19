// The people and Metrics the UI tests use: one new Workspace "E2E run <id>" per test (so specs and tests never meet) with an admin, a member and a guest
// who each have a real sign-in (GLOSSARY: Workspace, Membership role, Share, Submitter). It is made by the `people` fixture and
// removed when the test ends, so nothing is left behind and the demo's rows are never touched. Written like the core's
// database fixtures (packages/core/src/test/db-fixtures.ts), not through the app: it is test scaffolding for the LOCAL stack.
import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Stack } from "./stack";

export const WHO = ["admin", "member", "guest"] as const;
export type Who = (typeof WHO)[number];
export const ROLE: Record<Who, "admin" | "member" | "guest"> = { admin: "admin", member: "member", guest: "guest" };
const NAMES: Record<Who, string> = { admin: "Ada Admin", member: "Mia Member", guest: "Gus Guest" };

export type Person = { id: string; authId: string; name: string; email: string; password: string };
export type MetricRef = { id: number; slug: string; name: string };
export type World = { run: string; workspaceId: string; people: Record<Who, Person>; visits: MetricRef };

export const adminClient = (s: Stack): SupabaseClient => createClient(s.url, s.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

async function must<T extends { error: unknown }>(p: PromiseLike<T>): Promise<T> {
  const r = await p;
  if (r.error) throw new Error(`E2E setup failed: ${JSON.stringify(r.error)}`);
  return r;
}

/** Months as yyyy-mm-01, newest last, ending with last month: values for a Metric that has a history. */
export function recentMonths(n: number, now = new Date()): string[] {
  return Array.from({ length: n }, (_, i) => { const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (n - i), 1)); return d.toISOString().slice(0, 10); });
}

/** Adds a Metric owned by `owner` (a number with values per month); `submitters` may record values for it. */
export async function addMetric(db: SupabaseClient, workspaceId: string, owner: string, name: string, submitters: string[] = [], values: number[] = []): Promise<MetricRef> {
  const slug = `e2e-${randomUUID().slice(0, 8)}`;
  const { data } = await must(db.from("metrics").insert({
    slug, name, owner_id: owner, workspace_id: workspaceId, unit: "", format: "number", decimals: 0, period: "month",
    submission_rule: "overwrite", polarity: "higher", sources: ["web_form", "slack", "mail", "teams", "telegram", "api"],
  }).select("id").single());
  const id = (data as { id: number }).id;
  for (const s of submitters) await must(db.from("tokens").insert({ code: `tk-e2e-${randomUUID()}`, metric_id: id, submitter_id: s }));
  const months = recentMonths(values.length);
  if (values.length) await must(db.from("observations").insert(values.map((v, i) => ({ metric_id: id, period_start: months[i], value: v, submitter_id: submitters[0] ?? owner, source: "api", workspace_id: workspaceId }))));
  return { id, slug, name };
}

/** Shares a Metric with a person as a viewer. */
export async function shareMetric(db: SupabaseClient, workspaceId: string, metricId: number, personId: string) {
  await must(db.from("shares").insert({ workspace_id: workspaceId, object_type: "metric", object_id: metricId, user_id: personId, role: "viewer" }));
}

/** Takes that Share away again. */
export async function unshareMetric(db: SupabaseClient, workspaceId: string, metricId: number, personId: string) {
  await must(db.from("shares").delete().eq("workspace_id", workspaceId).eq("object_id", metricId).eq("user_id", personId));
}

/** Removes a Workspace made by a run, its people and their sign-ins. */
export async function removeWorld(db: SupabaseClient, w: Pick<World, "workspaceId" | "people">) {
  const ids = Object.values(w.people).map((p) => p.id);
  await db.from("breakdown_rows").delete().eq("workspace_id", w.workspaceId);
  await db.from("observations").delete().eq("workspace_id", w.workspaceId);
  await db.from("intake_log").delete().eq("workspace_id", w.workspaceId);
  const gone = await db.from("workspaces").delete().eq("id", w.workspaceId);
  if (gone.error) console.error(`E2E teardown: Workspace ${w.workspaceId} was not deleted: ${gone.error.message}`);
  await db.from("profiles").delete().in("id", ids);
  for (const p of Object.values(w.people)) await db.auth.admin.deleteUser(p.authId);
}

/** Removes what an earlier run left when it was killed (its Workspaces are named "E2E run …" and are more than a day old). */
export async function removeStale(db: SupabaseClient) {
  const { data } = await db.from("workspaces").select("id, name, created_at").like("name", "E2E run %");
  for (const w of data ?? []) {
    if (Date.now() - Date.parse(String(w.created_at)) < 86_400_000) continue;
    const { data: members } = await db.from("memberships").select("user_id").eq("workspace_id", w.id);
    const ids = (members ?? []).map((m) => m.user_id as string);
    const { data: profiles } = await db.from("profiles").select("id, auth_user_id").in("id", ids.length ? ids : ["-"]);
    await removeWorld(db, { workspaceId: w.id as string, people: Object.fromEntries((profiles ?? []).map((p) => [p.id, { id: p.id, authId: p.auth_user_id }])) as never });
  }
}

/** Makes a fresh Workspace with its three people (each with a password sign-in) and a Metric of visits that member and admin may see. */
export async function createWorld(s: Stack): Promise<World> {
  const db = adminClient(s);
  const run = randomUUID().slice(0, 8);
  const workspaceId = randomUUID();
  await must(db.from("workspaces").insert({ id: workspaceId, name: `E2E run ${run}` }));
  const people = {} as Record<Who, Person>;
  for (const who of WHO) {
    const email = `e2e-${who}-${run}@e2e.test`;
    const password = `E2e-${randomUUID()}`;
    const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !data.user) throw new Error(`E2E setup failed: the sign-in of ${who} was not made (${error?.message}).`);
    const id = `e2e-${who}-${run}`;
    await must(db.from("profiles").insert({ id, name: NAMES[who], role: "", color: "#4f46e5", email, auth_user_id: data.user.id }));
    await must(db.from("memberships").insert({ workspace_id: workspaceId, user_id: id, role: ROLE[who] }));
    people[who] = { id, authId: data.user.id, name: NAMES[who], email, password };
  }
  // Visits: owned by the admin, the member submits for it (so the member sees it), the guest is not shared with it.
  const visits = await addMetric(db, workspaceId, people.admin.id, `Visits ${run}`, [people.member.id], [40, 42, 45, 43, 47, 50]);
  return { run, workspaceId, people, visits };
}
