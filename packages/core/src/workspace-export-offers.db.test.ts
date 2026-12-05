// Offers in a Workspace Export against the real database (spec 0088 ticket 12; GLOSSARY: Offer, Workspace Export):
// the source lists the Offer it made, the target the one it received, by name only; no offered value is in either file;
// an ended Offer is not listed as received; nothing is listed while the Installation has Offers off.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { exportWorkspace } from "./workspace-export";
import { targetLabel } from "./workspace-export-offers";
import { readWorkspaceExportAll } from "./workspace-export-file";
import { forgetWorkspaceKey } from "./workspace-keys";
import { organisationIdOf, workspace } from "./test/db-fixtures";
import type { Actor } from "./actor";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 120_000 });
const saved = process.env.ZIFFR_SECRETS_KEY;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 54).toString("base64"); });
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  await db().from("installation_settings").delete().eq("name", "ZIFFR_OFFERS");
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = saved;
});
const must = async <T,>(p: PromiseLike<{ data: T; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.data; };

/** A person with a real sign-in, just now: an export needs it. */
async function account(personId: string) {
  const email = `auth-${randomUUID().slice(0, 8)}@example.test`;
  const password = `pw-${randomUUID()}`;
  const { data } = await db().auth.admin.createUser({ email, password, email_confirm: true });
  cleanups.push(async () => { await db().auth.admin.deleteUser(data.user!.id); });
  await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", personId);
  const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

async function download(actor: Actor) {
  const file = await exportWorkspace(actor);
  const chunks: Uint8Array[] = [];
  for await (const c of file.stream) chunks.push(c);
  const bytes = Buffer.concat(chunks);
  return { text: gunzipSync(bytes).toString("utf8"), records: (await readWorkspaceExportAll(bytes)).map((r) => r.record) };
}

/** A source Workspace that offers "Pipeline" (values 1234567 and 7654321) to a target of the same Organisation; both have a signed-in Owner. */
async function setup(on = true) {
  const src = await workspace("Source dept");
  const tgt = await workspace("Company HQ");
  cleanups.push(async () => { forgetWorkspaceKey(src.id); forgetWorkspaceKey(tgt.id); await tgt.cleanup(); await src.cleanup(); });
  const so = await src.person("owner", { email: `so-${randomUUID().slice(0, 6)}@example.com` });
  const to = await tgt.person("owner", { email: `to-${randomUUID().slice(0, 6)}@example.com` });
  await account(so); await account(to);
  const metric = await src.metric(so, { name: "Pipeline" });
  await src.value(metric.id, "2026-01-01", 1234567); await src.value(metric.id, "2026-02-01", 7654321);
  await must(db().from("workspaces").update({ organisation_id: await organisationIdOf(src.id), accepts_offers: true }).eq("id", tgt.id));
  if (on) await must(db().from("installation_settings").upsert({ name: "ZIFFR_OFFERS", value: "true" }));
  const offer = (await must(db().from("offers").insert({ source_workspace_id: src.id, target_workspace_id: tgt.id, metric_id: metric.id, created_by: so }).select("id").single())) as { id: number };
  return { src, tgt, metric, offer, srcActor: src.actor(so, "owner"), tgtActor: tgt.actor(to, "owner") };
}

describe("Workspace Export and Offers", () => {
  it("lists the Offer made, in the source, with the target's name", async () => {
    const s = await setup();
    const { records } = await download(s.srcActor);
    expect(records.find((r) => r.kind === "header")).toMatchObject({ format: "ziffr.workspace-export/3" });
    const made = records.filter((r) => r.kind === "offer" && r.direction === "made");
    expect(made).toContainEqual(expect.objectContaining({ name: "Pipeline", workspace: "Company HQ", state: "live", beyondMembers: false }));
  });

  it("lists the Offer received, in the target, by name only: no value, no Metric of its own", async () => {
    const s = await setup();
    const { records, text } = await download(s.tgtActor);
    const got = records.filter((r) => r.kind === "offer");
    expect(got).toContainEqual(expect.objectContaining({ direction: "received", name: "Pipeline", workspace: "Source dept", state: "live" }));
    for (const r of got) expect(r).not.toHaveProperty("metric");
    expect(records.some((r) => r.kind === "metric" && JSON.stringify(r).includes("Pipeline"))).toBe(false);
    expect(text).not.toContain("1234567");
    expect(text).not.toContain("7654321");
    expect(records.some((r) => r.kind === "value")).toBe(false);
  });

  it("does not list an ended Offer as received, and lists it as ended in the source", async () => {
    const s = await setup();
    await must(db().from("offers").update({ withdrawn_at: new Date().toISOString() }).eq("id", s.offer.id));
    const tgt = await download(s.tgtActor);
    expect(tgt.records.filter((r) => r.kind === "offer")).toHaveLength(0);
    const src = await download(s.srcActor);
    expect(src.records).toContainEqual(expect.objectContaining({ kind: "offer", direction: "made", name: "Pipeline", state: "ended" }));
  });

  it("lists nothing while the Installation has Offers off, and the file stays in the older format", async () => {
    const s = await setup(false);
    for (const actor of [s.srcActor, s.tgtActor]) {
      const { records } = await download(actor);
      expect(records.some((r) => r.kind === "offer")).toBe(false);
      expect((records.find((r) => r.kind === "header") as { format: string }).format).not.toContain("/3");
    }
  });
  const madeOf = async (actor: Actor) => (await download(actor)).records.filter((r) => r.kind === "offer" && r.direction === "made");

  it("names the target only while it is in the source's Organisation, otherwise 'another Workspace'", async () => {
    const s = await setup();
    expect(await madeOf(s.srcActor)).toContainEqual(expect.objectContaining({ workspace: "Company HQ" })); // positive control
    // The database refuses to move a Workspace today, so the stale pair is tried and, if refused, shown by the pure rule alone.
    const org = (await must(db().from("organisations").insert({ name: "Another" }).select("id").single())) as { id: string };
    cleanups.push(async () => { await db().from("organisations").delete().eq("id", org.id); });
    const moved = await db().from("workspaces").update({ organisation_id: org.id }).eq("id", s.tgt.id);
    expect(targetLabel({ organisation_id: "o1" }, { organisation_id: "o1", name: "Company HQ" })).toBe("Company HQ");
    expect(targetLabel({ organisation_id: "o1" }, { organisation_id: "o2", name: "Company HQ" })).toBe("another Workspace");
    expect(targetLabel({ organisation_id: null }, { organisation_id: null, name: "Company HQ" })).toBe("another Workspace");
    expect(targetLabel({ organisation_id: "o1" }, undefined)).toBe("another Workspace");
    if (moved.error) return;
    const made = await madeOf(s.srcActor);
    expect(made).toContainEqual(expect.objectContaining({ name: "Pipeline", workspace: "another Workspace", state: "paused" }));
    expect(JSON.stringify(made)).not.toContain("Company HQ");
  });

  it("does not write 'live' for a made Offer whose maker lost the right to offer it", async () => {
    const s = await setup();
    expect(await madeOf(s.srcActor)).toContainEqual(expect.objectContaining({ state: "live" })); // positive control
    const other = await s.src.person("owner", { email: `o2-${randomUUID().slice(0, 6)}@example.com` });
    await account(other);
    // The maker is an Owner who owns the Metric; they stop being either, so the right to offer it is gone (the sweep has not run).
    await must(db().from("metrics").update({ owner_id: other }).eq("id", s.metric.id));
    await must(db().from("memberships").update({ role: "member" }).eq("workspace_id", s.src.id).eq("user_id", s.srcActor.personId));
    const made = await madeOf(s.src.actor(other, "owner"));
    expect(made).toContainEqual(expect.objectContaining({ name: "Pipeline", state: "paused" }));
    expect(made.some((r) => (r as { state?: string }).state === "live")).toBe(false);
  });

  it("does not write 'live' for a made Offer whose target stopped accepting Offers", async () => {
    const s = await setup();
    expect(await madeOf(s.srcActor)).toContainEqual(expect.objectContaining({ state: "live" })); // positive control
    await must(db().from("workspaces").update({ accepts_offers: false }).eq("id", s.tgt.id));
    const made = await madeOf(s.srcActor);
    expect(made).toContainEqual(expect.objectContaining({ name: "Pipeline", state: "paused" }));
  });
});
