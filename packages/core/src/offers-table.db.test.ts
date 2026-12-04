// The table of Offers and the setting Accepts Offers against the real database (spec 0088 ticket 1, #1990; GLOSSARY: Offer,
// Accepts Offers): the rules the database keeps whichever code writes a row, and that no browser role reaches the table.
// Nothing in the core reads the table yet.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { erasePerson } from "./erase-person";
import { DEMO_WORKSPACE_ID } from "./team";
import { organisationIdOf, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0).reverse()) await c(); });
async function ws(name = "Offers") { const w = await workspace(name); cleanups.push(w.cleanup); return w; }

/** A Workspace of the same Organisation as `org` (a Workspace made by the fixture has an Organisation of its own). */
async function sibling(org: string) {
  const id = randomUUID();
  await db().from("workspaces").insert({ id, name: "Sibling", organisation_id: org, accepts_offers: true }).throwOnError();
  cleanups.push(async () => { await db().from("workspaces").delete().eq("id", id); });
  return id;
}
/** A source Workspace with a Metric and a target of the same Organisation. */
async function pair() {
  const src = await ws("Source"); const owner = await src.person("owner"); const metric = await src.metric(owner);
  const target = await sibling(await organisationIdOf(src.id));
  return { src, owner, metric, target };
}
const offer = (p: { src: { id: string }; metric: { id: number }; target: string }, over: Record<string, unknown> = {}) =>
  db().from("offers").insert({ source_workspace_id: p.src.id, target_workspace_id: p.target, metric_id: p.metric.id, ...over }).select("*").single();

describe("an Offer", () => {
  it("is made between two Workspaces of one Organisation, with the switch off", async () => {
    const p = await pair();
    const { data, error } = await offer(p);
    expect(error).toBeNull();
    expect(data).toMatchObject({ beyond_members: false, created_by: null, withdrawn_at: null });
  });

  it("is refused across Organisations", async () => {
    const p = await pair();
    const org = (await db().from("organisations").insert({ name: "Another" }).select("id").single().throwOnError()).data!.id as string;
    const other = await sibling(org);
    cleanups.push(async () => { await db().from("organisations").delete().eq("id", org); });
    expect((await offer({ ...p, target: other })).error?.code).toBe("ZF490");
  });

  it("is refused from a Workspace to itself", async () => {
    const p = await pair();
    expect((await offer({ ...p, target: p.src.id })).error).not.toBeNull();
  });

  it("is refused for a Metric of another Workspace", async () => {
    const p = await pair();
    const elsewhere = await sibling(await organisationIdOf(p.src.id));
    expect((await offer({ ...p, src: { id: elsewhere } })).error?.code).toBe("ZF491");
  });

  it("is refused for the demo", async () => {
    const p = await pair();
    expect((await offer(p, { target_workspace_id: DEMO_WORKSPACE_ID })).error).not.toBeNull();
  });

  it("is allowed once per Metric and target while live, and again after it was withdrawn", async () => {
    const p = await pair();
    const first = await offer(p); expect(first.error).toBeNull();
    expect((await offer(p)).error?.code).toBe("23505");
    await db().from("offers").update({ withdrawn_at: new Date().toISOString(), beyond_members: true }).eq("id", first.data!.id).throwOnError();
    expect((await offer(p)).error).toBeNull();
  });

  it("never changes its Metric, Workspaces, id or time", async () => {
    const p = await pair(); const second = await p.src.metric(p.owner);
    const other = await sibling(await organisationIdOf(p.src.id));
    const { data } = await offer(p);
    const change = async (patch: Record<string, unknown>) => (await db().from("offers").update(patch).eq("id", data!.id)).error?.code;
    expect(await change({ metric_id: second.id })).toBe("ZF492");
    expect(await change({ target_workspace_id: other })).toBe("ZF492");
    expect(await change({ source_workspace_id: other })).toBe("ZF492");
    expect(await change({ created_at: "2020-01-01T00:00:00Z" })).toBe("ZF492");
    expect(await change({ id: randomUUID() })).toBe("ZF492");
  });

  it("never comes back once withdrawn, and then does not change", async () => {
    const p = await pair(); const { data } = await offer(p);
    const upd = async (patch: Record<string, unknown>) => (await db().from("offers").update(patch).eq("id", data!.id)).error?.code;
    expect(await upd({ withdrawn_at: new Date().toISOString() })).toBeUndefined();
    expect(await upd({ withdrawn_at: null })).toBe("ZF492");
    expect(await upd({ withdrawn_at: "2020-01-01T00:00:00Z" })).toBe("ZF492");
    expect(await upd({ beyond_members: true })).toBe("ZF492");
    expect((await offer(p)).error).toBeNull();
  });

  it("keeps its maker or loses it, never gets another", async () => {
    const p = await pair(); const maker = await p.src.person("member"); const other = await p.src.person("member");
    const { data } = await offer(p, { created_by: maker });
    const upd = async (patch: Record<string, unknown>) => (await db().from("offers").update(patch).eq("id", data!.id)).error?.code;
    expect(await upd({ created_by: other })).toBe("ZF492");
    expect(await upd({ created_by: maker })).toBeUndefined();
    expect(await upd({ created_by: null })).toBeUndefined();
  });

  it("goes with either Workspace, and with its Metric", async () => {
    const p = await pair(); const spare = await p.src.metric(p.owner);
    const a = (await offer(p)).data!; const b = (await offer({ ...p, metric: spare })).data!;
    await db().from("metrics").delete().eq("id", spare.id).throwOnError();
    expect((await db().from("offers").select("id").eq("id", b.id)).data).toEqual([]);
    await db().from("workspaces").delete().eq("id", p.target).throwOnError();
    expect((await db().from("offers").select("id").eq("id", a.id)).data).toEqual([]);
    const q = await pair(); const c = (await offer(q)).data!;
    await db().from("metrics").delete().eq("workspace_id", q.src.id);
    await db().from("workspaces").delete().eq("id", q.src.id).throwOnError();
    expect((await db().from("offers").select("id").eq("id", c.id)).data).toEqual([]);
  });

  it("stays with the Metric when the person who made it is erased", async () => {
    const p = await pair(); const maker = await p.src.person("member");
    const { data } = await offer(p, { created_by: maker });
    await p.src.dropMember(maker);
    await erasePerson({ personId: maker });
    expect((await db().from("offers").select("id, created_by, withdrawn_at").eq("id", data!.id).single()).data).toEqual({ id: data!.id, created_by: null, withdrawn_at: null });
  });

  it("is not reachable by the public roles", async () => {
    const p = await pair(); await offer(p);
    const anon = process.env.SUPABASE_ANON_KEY;
    if (!anon) return; // same as the other public-role tests: without the key there is nothing to try
    const { createClient } = await import("@supabase/supabase-js");
    const pub = createClient(process.env.SUPABASE_URL!, anon, { auth: { persistSession: false } });
    expect((await pub.from("offers").select("*")).data ?? []).toEqual([]);
    expect((await pub.from("offers").insert({ source_workspace_id: p.src.id, target_workspace_id: p.target, metric_id: p.metric.id })).error).not.toBeNull();
  });
});

describe("Accepts Offers", () => {
  it("is off for a new Workspace", async () => {
    const w = await ws();
    expect((await db().from("workspaces").select("accepts_offers").eq("id", w.id).single()).data).toEqual({ accepts_offers: false });
  });
});
