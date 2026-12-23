// Organisation Export (GLOSSARY: Organisation Export; spec 0111 ticket 5), against the real database: who may export, that each
// file is the Workspace Export as that person and is checked by its digest in the manifest, that the manifest is last and holds
// no value, and that a Workspace without an Owner among the Admins is named and nothing is made.
import { gunzipSync } from "node:zlib";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { importOrganisation, previewOrganisationImport } from "./organisation-import";
import { createClient } from "@supabase/supabase-js";
import { createHash, randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkOrganisationExportManifest, type OrganisationExportManifest } from "@ziffr/pack";
import { Forbidden } from "./actor";
import { db } from "./db";
import { createMetric, type MetricEffects } from "./metrics";
import { exportOrganisation, organisationExportState, OrganisationExportRefused } from "./organisation-export";
import { workspace } from "./test/db-fixtures";
import { SIGN_IN_WINDOW_MS, SignInTooOld } from "./workspace-export";
import { readWorkspaceExportAll } from "./workspace-export-file";
import { forgetWorkspaceKey } from "./workspace-keys";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 120_000 });
const saved = process.env.ZIFFR_SECRETS_KEY;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => { process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 57).toString("base64"); });
afterEach(async () => {
  for (const c of cleanups.splice(0).reverse()) await c().catch(() => {});
  if (saved === undefined) delete process.env.ZIFFR_SECRETS_KEY;
  else process.env.ZIFFR_SECRETS_KEY = saved;
});
const quiet: MetricEffects = { recordCreated: async () => {}, promptSubmitter: async () => false };

/** Gives a person a real sign-in, as of just now. */
async function signIn(personId: string) {
  const email = `auth-${randomUUID().slice(0, 8)}@example.test`;
  const password = `pw-${randomUUID()}`;
  const { data } = await db().auth.admin.createUser({ email, password, email_confirm: true });
  cleanups.push(async () => { await db().auth.admin.deleteUser(data.user!.id); });
  await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", personId);
  const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

/** An Organisation of Workspaces "Alpha" and "Beta", each with a Metric, and one person who is Owner of both (and an Admin unless `admin` is false). */
async function organisation(options: { admin?: boolean; ownBeta?: boolean } = {}) {
  const org = (await db().from("organisations").insert({ name: "Test Org" }).select("id").single().throwOnError()).data!.id as string;
  cleanups.push(async () => { await db().from("organisations").delete().eq("id", org); });
  const made = [];
  for (const name of ["Alpha", "Beta"]) {
    const w = await workspace(name, { organisation: org });
    cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
    made.push(w);
  }
  const boss = await made[0].person("owner", { email: `boss-${randomUUID().slice(0, 6)}@example.com` });
  // Beta: the same person as a plain Member, or as Owner.
  await db().from("memberships").insert({ workspace_id: made[1].id, user_id: boss, role: options.ownBeta === false ? "member" : "owner" }).throwOnError();
  await made[1].person("owner");
  if (options.admin !== false) await db().from("organisation_admins").insert({ organisation_id: org, person_id: boss }).throwOnError();
  await signIn(boss);
  await createMetric(made[0].actor(boss, "owner"), { name: "Secret revenue 7731", period: "month", aggregation: "sum", polarity: "higher" }, quiet);
  await createMetric(made[1].actor(boss, "owner"), { name: "Beta thing", period: "month", aggregation: "sum", polarity: "higher" }, quiet);
  return { org, boss, made };
}

/** Reads the tar archive back: every entry's name and bytes, in order. */
function untar(bytes: Buffer): { name: string; data: Buffer }[] {
  const out: { name: string; data: Buffer }[] = [];
  for (let at = 0; at + 512 <= bytes.length;) {
    const h = bytes.subarray(at, at + 512);
    if (h.every((b) => b === 0)) break;
    const name = h.subarray(0, 100).toString("ascii").replace(/\0.*$/s, "");
    const size = parseInt(h.subarray(124, 135).toString("ascii"), 8);
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : h[i];
    expect(sum).toBe(parseInt(h.subarray(148, 154).toString("ascii"), 8));
    out.push({ name, data: Buffer.from(bytes.subarray(at + 512, at + 512 + size)) });
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}
async function download(person: { personId: string }, orgId: string, options: Parameters<typeof exportOrganisation>[2] = {}) {
  const file = await exportOrganisation(person, orgId, options);
  const chunks: Uint8Array[] = [];
  for await (const c of file.stream) chunks.push(c);
  return { file, entries: untar(Buffer.concat(chunks)) };
}

describe("an Organisation Export", () => {
  it("keeps the pairs of parts across Workspaces as labels, and the import gives them one new lineage id", async () => {
    const s = await organisation();
    const ids: string[] = s.made.map((w) => w.id);
    const metricsOf = async (ws: string[]) => (await db().from("metrics").select("id, name, workspace_id, lineage_id").in("workspace_id", ws).order("name").throwOnError()).data!;
    const [beta, alpha] = await metricsOf(ids);
    expect(beta.lineage_id).not.toBe(alpha.lineage_id);
    // As a Promotion leaves two parts: one lineage id in both Workspaces.
    await db().from("metrics").update({ lineage_id: alpha.lineage_id }).eq("id", beta.id).throwOnError();

    const file = await exportOrganisation({ personId: s.boss }, s.org);
    const chunks: Uint8Array[] = [];
    for await (const c of file.stream) chunks.push(c);
    const bytes = Buffer.concat(chunks);
    const labels: string[] = [];
    for (const e of untar(bytes).filter((x) => x.name.startsWith("workspaces/"))) {
      const records = (await readWorkspaceExportAll(e.data)).map((r) => r.record);
      expect(records[0]).toMatchObject({ format: "ziffr.workspace-export/6" });
      labels.push(...records.flatMap((r) => (r.kind === "metric" && r.lineage ? [r.lineage] : [])));
      expect(gunzipSync(e.data).toString("utf8")).not.toContain(alpha.lineage_id);
    }
    expect(labels).toHaveLength(2);
    expect(new Set(labels).size).toBe(1);

    const path = join(tmpdir(), `ziffr-lineage-${randomUUID()}.tar`);
    await writeFile(path, bytes);
    const report = await previewOrganisationImport({ personId: s.boss }, path);
    await writeFile(path, bytes);
    const result = await importOrganisation({ personId: s.boss }, path, report.confirmation);
    const made = ((await db().from("memberships").select("workspace_id").eq("user_id", s.boss).throwOnError()).data ?? []).map((m) => m.workspace_id as string).filter((id) => !ids.includes(id));
    cleanups.push(async () => { for (const id of made) { forgetWorkspaceKey(id); await db().from("workspaces").delete().eq("id", id); } });
    expect(result.workspaces).toHaveLength(2);
    const copies = await metricsOf(made);
    expect(copies).toHaveLength(2);
    expect(copies[0].lineage_id).toBe(copies[1].lineage_id);
    // Never the id the file came from: a file cannot pair with a Workspace that exists.
    expect(copies[0].lineage_id).not.toBe(alpha.lineage_id);
  });

  it("is one file per Workspace and a manifest last, each file checked by its digest, holding no value or address", async () => {
    const s = await organisation();
    const { file, entries } = await download({ personId: s.boss }, s.org);
    expect(entries.map((e) => e.name)).toEqual(["workspaces/01-alpha.jsonl.gz", "workspaces/02-beta.jsonl.gz", "manifest.json"]);
    const text = entries[2].data.toString("utf8");
    const check = checkOrganisationExportManifest(JSON.parse(text));
    expect(check.ok).toBe(true);
    const manifest = JSON.parse(text) as OrganisationExportManifest;
    expect(manifest.organisation.name).toBe("Test Org");
    expect(manifest.workspaces.map((w) => w.name)).toEqual(["Alpha", "Beta"]);
    for (const [i, w] of manifest.workspaces.entries()) {
      expect(w.size).toBe(entries[i].data.length);
      expect(w.digest).toBe(`sha256:${createHash("sha256").update(entries[i].data).digest("hex")}`);
      expect(w.counts.metric).toBe(1);
      // Each is a whole Workspace Export, which its own reader checks (header digest included).
      const records = (await readWorkspaceExportAll(entries[i].data)).map((r) => r.record);
      expect(records.some((r) => r.kind === "metric")).toBe(true);
    }
    // The manifest says what each file holds and nothing of its content: no Metric name, no address, no id of a row.
    expect(text).not.toContain("Secret revenue");
    expect(text).not.toContain("example.com");
    expect(text).not.toContain(s.made[0].id);
    expect(file.workspaces.map((w) => w.name)).toEqual(["Alpha", "Beta"]);
  });

  it("makes a manifest that passes its check for awkward names and a Workspace with something left out, holding no name of an item", async () => {
    const s = await organisation();
    await db().from("workspaces").update({ name: "<b>" + "x".repeat(120) }).eq("id", s.made[0].id).throwOnError();
    await db().from("workspaces").update({ name: "a b c d e f g h i j k l" }).eq("id", s.made[1].id).throwOnError();
    await createMetric(s.made[0].actor(s.boss, "owner"), { name: "Churn <30d", period: "month", aggregation: "sum", polarity: "higher" }, quiet);
    const { entries } = await download({ personId: s.boss }, s.org);
    const text = entries.at(-1)!.data.toString("utf8");
    expect(checkOrganisationExportManifest(JSON.parse(text)).ok).toBe(true);
    expect(text).not.toContain("Churn");
    expect(entries[1].name).toMatch(/^workspaces\/02-a-b-c-d\.jsonl\.gz$/);
  });

  it("is refused to a caller reached through a key, and one Organisation Export runs at a time", async () => {
    const s = await organisation();
    await expect(exportOrganisation({ personId: s.boss, viaKey: true }, s.org)).rejects.toBeInstanceOf(Forbidden);
    const first = await exportOrganisation({ personId: s.boss }, s.org);
    const second = await exportOrganisation({ personId: s.boss }, s.org);
    const it1 = first.stream[Symbol.asyncIterator]();
    await it1.next();
    await expect(second.stream.next()).rejects.toThrow(/already running/);
    await it1.return?.(undefined);
    const third = await exportOrganisation({ personId: s.boss }, s.org);
    await expect(third.stream.next()).resolves.toBeTruthy();
    await third.stream.return(undefined);
  });

  it("is refused to an Organisation Admin who is not Owner of every Workspace, naming the others, and makes nothing", async () => {
    const s = await organisation({ ownBeta: false });
    const err = await exportOrganisation({ personId: s.boss }, s.org).catch((e) => e);
    expect(err).toBeInstanceOf(OrganisationExportRefused);
    expect((err as OrganisationExportRefused).lacking).toEqual(["Beta"]);
    const { count } = await db().from("audit_events").select("id", { count: "exact", head: true }).in("workspace_id", s.made.map((w) => w.id)).eq("kind", "export.workspace");
    expect(count).toBe(0);
  });

  it("is refused to an Owner of every Workspace who is not an Organisation Admin", async () => {
    const s = await organisation({ admin: false });
    await expect(exportOrganisation({ personId: s.boss }, s.org)).rejects.toBeInstanceOf(Forbidden);
    expect(await organisationExportState(s.made[0].actor(s.boss, "owner"))).toBeNull();
  });

  it("is refused to anyone else, and to an old sign-in", async () => {
    const s = await organisation();
    const member = await s.made[0].person("member");
    await expect(exportOrganisation({ personId: member }, s.org)).rejects.toBeInstanceOf(Forbidden);
    await expect(exportOrganisation({ personId: s.boss }, s.org, { now: new Date(Date.now() + SIGN_IN_WINDOW_MS + 60_000) })).rejects.toBeInstanceOf(SignInTooOld);
    await expect(exportOrganisation({ personId: s.boss }, randomUUID())).rejects.toBeInstanceOf(Forbidden);
  });

  it("tells the Admin, on the page, which Workspaces they are not Owner of", async () => {
    const s = await organisation({ ownBeta: false });
    expect(await organisationExportState(s.made[0].actor(s.boss, "owner"))).toMatchObject({ organisationName: "Test Org", workspaces: 2, lacking: ["Beta"], signedInRecently: true });
  });
});
