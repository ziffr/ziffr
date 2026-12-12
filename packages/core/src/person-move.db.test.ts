// Person Move against the database (GLOSSARY: Person Move): only the person themselves, a round trip of their own
// settings, a dry run that writes nothing, Alerts that arrive paused, and a hostile file that makes nothing.
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkPersonMove, writePersonMove } from "@ziffr/pack/person-move";
import { Forbidden } from "./actor";
import { createAlert } from "./alerts";
import { db } from "./db";
import { DataDownloadLimit } from "./personal-data";
import { PERSON_MOVES_PER_HOUR, PersonMoveRefused, PersonMoveSignInTooOld, exportPersonMove, importPersonMove, previewPersonMove } from "./person-move";
import { setPreference } from "./questions";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });
const undo: (() => Promise<unknown>)[] = [];
afterEach(async () => { for (const u of undo.splice(0).reverse()) await u(); });
process.env.ZIFFR_SECRETS_KEY ??= Buffer.alloc(32, 61).toString("base64");

/** Gives a person a sign-in of their own, signed in just now unless `signIn` is false. */
async function account(personId: string, signIn = true) {
  const email = `mv-${randomUUID().slice(0, 8)}@example.test`;
  const password = randomUUID();
  const { data, error } = await db().auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  undo.push(() => db().auth.admin.deleteUser(data.user!.id));
  await db().from("profiles").update({ auth_user_id: data.user!.id, email }).eq("id", personId);
  if (signIn) {
    const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
    const { error: failed } = await client.auth.signInWithPassword({ email, password });
    if (failed) throw failed;
  }
}
const fresh = () => ({ sessionStartedAt: new Date() });
const ws = async (name: string) => { const w = await workspace(name); undo.push(w.cleanup); return w; };
/** The file with its one Workspace named as `name` (and the Role given), as if made elsewhere. */
function asFor(text: string, name: string, role?: "owner") {
  const f = checkPersonMove(text);
  if (!f.ok) throw new Error("export is not readable");
  return writePersonMove({ ...f.body, workspaces: [{ ...f.body.workspaces.find((x) => x.name === "Move Space")!, name, ...(role ? { role } : {}) }] }, { ziffr: "0.1.0", exportedAt: new Date().toISOString() });
}
const alertCount = async (workspaceId: string, personId: string) => (await db().from("alerts").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("person_id", personId)).count;

/** A person with settings in a source Workspace, and a target Workspace of the same name holding the same Metric name. */
async function setup() {
  const src = await ws("Move Space");
  const dst = await ws("Move Target");
  const boss = await src.person("owner");
  const me = await src.person("member");
  await account(me);
  const m = await src.metric(boss, { name: "Cash" });
  await src.share(m.id, me);
  const bossDst = await dst.person("owner");
  await db().from("memberships").insert({ workspace_id: dst.id, user_id: me, role: "member" });
  const md = await dst.metric(bossDst, { name: "Cash" });
  await dst.share(md.id, me);
  const a = src.actor(me, "member");
  await createAlert(a, { metricId: m.id, condition: { kind: "below", value: "100" }, delivery: "email", includeUnapproved: true });
  await createAlert(a, { metricId: m.id, condition: { kind: "at_or_above", value: "500" } });
  await setPreference(a, me, "reminder", "email");
  const hook = await db().from("webhooks").insert({ id: randomUUID(), workspace_id: src.id, owner_id: me, created_by: me, name: "My hook", url: "https://hooks.example.test/secret-path", secret: "whsec-secret", events: [] });
  if (hook.error) throw hook.error;
  return { src, dst, me, boss, m, md };
}

describe("exportPersonMove", () => {
  it("carries the person's own settings and no secret, address or value", async () => {
    const s = await setup();
    const { text, filename } = await exportPersonMove({ personId: s.me }, fresh());
    expect(filename).toMatch(/^ziffr-person-move-/);
    const r = checkPersonMove(text);
    const mine = r.ok ? r.body.workspaces.find((x) => x.name === "Move Space") : undefined;
    expect(mine).toMatchObject({ role: "member", personalWebhooks: ["My hook"], deliveryPreferences: [{ kind: "reminder", ways: ["email"] }] });
    expect(mine?.alerts).toHaveLength(2);
    for (const never of ["secret-path", "whsec", "example.test", "hooks.example", "Authorization"]) expect(text).not.toContain(never);
  }, 120_000);

  it("is only for the person, signed in recently, and never through a key", async () => {
    const s = await setup();
    await expect(exportPersonMove({ personId: s.boss }, fresh())).rejects.toBeInstanceOf(Forbidden); // someone with no sign-in of their own
    await expect(exportPersonMove({ personId: s.me, key: { id: "k", scopes: ["read"] } } as never, fresh())).rejects.toBeInstanceOf(Forbidden);
    await expect(exportPersonMove({ personId: s.me, viaKey: true } as never, fresh())).rejects.toBeInstanceOf(Forbidden);
    await expect(exportPersonMove({ personId: "x".repeat(80) }, fresh())).rejects.toBeInstanceOf(Forbidden);
    await expect(exportPersonMove({ personId: s.me }, { sessionStartedAt: new Date(Date.now() - 3_600_000) })).rejects.toBeInstanceOf(PersonMoveSignInTooOld);
    await expect(exportPersonMove({ personId: s.me }, { sessionStartedAt: null })).rejects.toBeInstanceOf(PersonMoveSignInTooOld);
  }, 120_000);

  it("counts against an hourly limit", async () => {
    const s = await setup();
    for (let i = 0; i < PERSON_MOVES_PER_HOUR; i++) await exportPersonMove({ personId: s.me }, fresh());
    await expect(exportPersonMove({ personId: s.me }, fresh())).rejects.toBeInstanceOf(DataDownloadLimit);
  }, 120_000);
});

describe("importPersonMove", () => {
  it("round-trips: a dry run writes nothing, then confirmed Alerts arrive paused and nothing is sent", async () => {
    const s = await setup();
    const file = asFor((await exportPersonMove({ personId: s.me }, fresh())).text, "Move Target");
    const report = await previewPersonMove({ personId: s.me }, file, fresh());
    expect(report.workspaces[0]).toMatchObject({ here: true, alertsToMake: 2, deliveryPreferencesToSet: 1, personalWebhooksToMakeAgain: ["My hook"] });
    const prefsBefore = (await db().from("delivery_preferences").select("kind", { count: "exact", head: true }).eq("workspace_id", s.dst.id).eq("user_id", s.me)).count;
    expect(await previewPersonMove({ personId: s.me }, file, fresh())).toEqual(report);
    expect(await alertCount(s.dst.id, s.me)).toBe(0);
    await expect(importPersonMove({ personId: s.me }, file, { ...fresh(), confirm: "sha256:" + "0".repeat(64) })).rejects.toBeInstanceOf(PersonMoveRefused);
    expect(await alertCount(s.dst.id, s.me)).toBe(0);
    const done = await importPersonMove({ personId: s.me }, file, { ...fresh(), confirm: report.digest });
    expect(done.made).toEqual({ deliveryPreferences: 1, alerts: 2, refused: 0 });
    const rows = await db().from("alerts").select("paused_by_person").eq("workspace_id", s.dst.id).eq("person_id", s.me);
    expect(rows.data).toEqual([{ paused_by_person: true }, { paused_by_person: true }]);
    expect((await db().from("delivery_preferences").select("kind, connector").eq("workspace_id", s.dst.id).eq("user_id", s.me)).data).toEqual([{ kind: "reminder", connector: "email" }]);
    expect(prefsBefore).toBe(0);
    // Nothing was sent and no Webhook was made.
    expect((await db().from("deliveries").select("id", { count: "exact", head: true }).eq("recipient_id", s.me).eq("workspace_id", s.dst.id)).count).toBe(0);
    expect((await db().from("webhooks").select("id", { count: "exact", head: true }).eq("workspace_id", s.dst.id)).count).toBe(0);
    // Reading it again makes nothing more.
    const again = await previewPersonMove({ personId: s.me }, file, fresh());
    expect(again.workspaces[0]).toMatchObject({ alertsToMake: 0, alertsAlreadyThere: 2, deliveryPreferencesToSet: 0 });
  }, 180_000);

  it("makes Alerts paused in a Workspace where the Metric has the same name, and leaves out one the person cannot see", async () => {
    const s = await setup();
    const target = await ws("Elsewhere");
    const tBoss = await target.person("owner");
    const hidden = await target.metric(tBoss, { name: "Cash" });
    await db().from("memberships").insert({ workspace_id: target.id, user_id: s.me, role: "member" });
    const renamed = asFor((await exportPersonMove({ personId: s.me }, fresh())).text, "Elsewhere");
    const report = await previewPersonMove({ personId: s.me }, renamed, fresh());
    expect(report.workspaces[0]).toMatchObject({ here: true, alertsToMake: 0, alertsLeftOut: 2 }); // the Metric is not shared with them
    await target.share(hidden.id, s.me);
    const seen = await previewPersonMove({ personId: s.me }, renamed, fresh());
    expect(seen.workspaces[0]).toMatchObject({ alertsToMake: 2, alertsLeftOut: 0 });
    const done = await importPersonMove({ personId: s.me }, renamed, { ...fresh(), confirm: seen.digest });
    expect(done.made.alerts).toBe(2);
    const rows = await db().from("alerts").select("paused_by_person").eq("workspace_id", target.id).eq("person_id", s.me);
    expect(rows.data).toEqual([{ paused_by_person: true }, { paused_by_person: true }]);
    // Run again: nothing more is made.
    const second = await importPersonMove({ personId: s.me }, renamed, { ...fresh(), confirm: seen.digest });
    expect(second.made.alerts).toBe(0);
    expect(await alertCount(target.id, s.me)).toBe(2);
  }, 180_000);

  it("never grants anything: a Workspace the person is not in, another person and a key are refused or left out", async () => {
    const s = await setup();
    const stranger = await ws("Stranger Space");
    const owner = await stranger.person("owner");
    const renamed = asFor((await exportPersonMove({ personId: s.me }, fresh())).text, "Stranger Space", "owner");
    const report = await previewPersonMove({ personId: s.me }, renamed, fresh());
    expect(report.workspaces[0]).toMatchObject({ here: false, roleHere: null, alertsToMake: 0 });
    await importPersonMove({ personId: s.me }, renamed, { ...fresh(), confirm: report.digest });
    expect((await db().from("memberships").select("role").eq("workspace_id", stranger.id).eq("user_id", s.me)).data).toEqual([]);
    expect(await alertCount(stranger.id, s.me)).toBe(0);
    // Another person's file read by someone else is only ever applied to the reader's own account.
    const other = await stranger.person("member");
    await account(other);
    await db().from("memberships").delete().eq("user_id", other).eq("workspace_id", stranger.id);
    await expect(importPersonMove({ personId: owner }, renamed, { ...fresh(), confirm: report.digest })).rejects.toBeInstanceOf(Forbidden); // no sign-in of their own
    await expect(previewPersonMove({ personId: s.me, key: { id: "k", scopes: [] } } as never, renamed, fresh())).rejects.toBeInstanceOf(Forbidden);
    await expect(importPersonMove({ personId: s.me, viaKey: true } as never, renamed, { ...fresh(), confirm: report.digest })).rejects.toBeInstanceOf(Forbidden);
    await expect(importPersonMove({ personId: s.me }, renamed, { sessionStartedAt: null, confirm: report.digest })).rejects.toBeInstanceOf(PersonMoveSignInTooOld);
  }, 180_000);

  it("refuses a hostile file before anything is made", async () => {
    const s = await setup();
    const good = (await exportPersonMove({ personId: s.me }, fresh())).text;
    const before = await alertCount(s.dst.id, s.me);
    const [head, body] = good.split("\n");
    const hostile = [
      good.replace("Cash", "Cush"), // digest
      good.slice(0, 40), // cut off
      `${head}\n${body!.replace('"kind":"person"', '"kind":"person","token":"abc"')}\n`, // digest, then schema
      writePersonMove({ ...(JSON.parse(body!) as Record<string, unknown>), workspaces: [{ name: "Move Space", role: "owner", deliveryPreferences: [], alerts: [{ metric: "Cash", kind: "below", level: "1e9; --", delivery: "usual", includeUnapproved: false }], personalWebhooks: [{ name: "x", url: "https://evil.example" }], starterKitDrafts: [] }] } as never, { ziffr: "0.1.0", exportedAt: new Date().toISOString() }),
      "x".repeat(2_000_000),
      `{"kind":"header","format":"ziffr.workspace-export/4","ziffr":"0.1.0","exportedAt":"2026-12-12T10:00:00.000Z"}\n{}\n`,
    ];
    for (const file of hostile) {
      await expect(previewPersonMove({ personId: s.me }, file, fresh())).rejects.toBeInstanceOf(PersonMoveRefused);
      await expect(importPersonMove({ personId: s.me }, file, { ...fresh(), confirm: "sha256:" + "0".repeat(64) })).rejects.toBeInstanceOf(PersonMoveRefused);
    }
    expect(await alertCount(s.dst.id, s.me)).toBe(before);
  }, 180_000);
});

describe("two Workspaces of one name", () => {
  it("are left out of the file and said so, and the import never applies to an ambiguous name", async () => {
    const s = await setup();
    const twin = await ws("Move Space");
    await db().from("memberships").insert({ workspace_id: twin.id, user_id: s.me, role: "member" });
    const { text } = await exportPersonMove({ personId: s.me }, fresh());
    const r = checkPersonMove(text);
    if (!r.ok) throw new Error("not readable");
    expect(r.body.workspaces.map((w) => w.name)).not.toContain("Move Space");
    expect(r.body.workspaces.map((w) => w.name)).not.toContain("Move Space (2)");
    expect(r.body.leftOut.find((l) => l.what.startsWith("Workspaces whose name"))?.count).toBe(2);
    // A file made elsewhere that names the shared name reaches neither of them.
    const file = writePersonMove({ ...r.body, workspaces: [{ name: "Move Space", role: "member", deliveryPreferences: [], alerts: [{ metric: "Cash", kind: "below", level: "5", delivery: "email", includeUnapproved: false } as never], personalWebhooks: [], starterKitDrafts: [] }] }, { ziffr: "0.1.0", exportedAt: new Date().toISOString() });
    const report = await previewPersonMove({ personId: s.me }, file, fresh());
    expect(report.workspaces[0]).toMatchObject({ here: false, alertsToMake: 0 });
    await importPersonMove({ personId: s.me }, file, { ...fresh(), confirm: report.digest });
    expect(await alertCount(s.src.id, s.me)).toBe(2);
    expect(await alertCount(twin.id, s.me)).toBe(0);
  }, 180_000);
});
