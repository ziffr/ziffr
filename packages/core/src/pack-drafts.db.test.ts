// Pack Drafts in the core against the real database (spec 0073, ticket 1; GLOSSARY: Pack Draft): a draft is its creator's
// alone (not an Owner's, a Guest's, another Workspace's or an Access Key's), the demo keeps none, the limits hold (also
// under parallel requests), the document comes back exactly, is sealed with the Pack's name and sealed a few rows at a
// time, the list reads no document, and a draft goes with the creator's membership, their person and the Workspace.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Actor, Forbidden, Refused } from "./actor";
import { db } from "./db";
import { DemoReadOnly } from "./demo";
import { removeMember } from "./handover";
import { setRole } from "./invitations";
import { createPackDraft, deletePackDraft, listPackDrafts, PACK_DRAFT_LIMITS, readPackDraft, replacePackDraft } from "./pack-drafts";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspace } from "./test/db-fixtures";
import { reencryptionJob } from "./workspace-key-job";
import { forgetWorkspaceKey, isSealed } from "./workspace-keys";

const PACK = readFileSync(join(__dirname, "../../../packs/sports-club.pack.json"), "utf8");
const { name: NAME, version: VERSION } = JSON.parse(PACK) as { name: string; version: string };
/** The same Pack under another name, as text of its own layout. */
const named = (name: string) => JSON.stringify({ ...JSON.parse(PACK), name }, null, 4);
/** The Pack padded with spaces to exactly `bytes` bytes: still the same Pack. */
const padded = (bytes: number) => PACK + " ".repeat(bytes - Buffer.byteLength(PACK, "utf8"));

const savedKey = process.env.ZIFFR_SECRETS_KEY;
const savedSwitch = process.env.ZIFFR_PACK_DRAFTS;
const cleanups: (() => Promise<void>)[] = [];
beforeEach(() => {
  process.env.ZIFFR_PACK_DRAFTS = "1";
  process.env.ZIFFR_SECRETS_KEY = Buffer.alloc(32, 73).toString("base64");
});
afterEach(async () => {
  vi.restoreAllMocks();
  for (const c of cleanups.splice(0)) await c().catch(() => {});
  if (savedKey === undefined) delete process.env.ZIFFR_SECRETS_KEY; else process.env.ZIFFR_SECRETS_KEY = savedKey;
  if (savedSwitch === undefined) delete process.env.ZIFFR_PACK_DRAFTS; else process.env.ZIFFR_PACK_DRAFTS = savedSwitch;
}, 120_000);

async function ws() {
  const w = await workspace("Drafts");
  cleanups.push(async () => { forgetWorkspaceKey(w.id); await w.cleanup(); });
  return w;
}
const rows = async (workspaceId: string) => (await db().from("pack_drafts").select("id, person_id, document, name, version, updated_at").eq("workspace_id", workspaceId).order("id").throwOnError()).data!;
/** What the database is asked while `work` runs: each request's address and body. */
async function asked(work: () => Promise<unknown>) {
  const spy = vi.spyOn(globalThis, "fetch");
  await work();
  const requests = spy.mock.calls.map(([input, init]) => ({ url: new URL(String(input)), body: typeof init?.body === "string" ? init.body : "" }));
  spy.mockRestore();
  return requests;
}
/** Every operation on one draft, as one actor. */
const everything = (actor: Actor, id: string) => [
  () => listPackDrafts(actor), () => readPackDraft(actor, id), () => createPackDraft(actor, PACK),
  () => replacePackDraft(actor, id, named("Taken over")), () => deletePackDraft(actor, id),
];

describe("a creator's own Pack Draft", () => {
  it.each(["owner", "admin", "member"] as const)("is made, listed, read exactly, replaced and deleted by an %s", async (role) => {
    const w = await ws();
    const me = w.actor(await w.person(role), role);
    const { id } = await createPackDraft(me, PACK);
    expect(await listPackDrafts(me)).toEqual([{ id, name: NAME, version: VERSION, fromGithub: false, updatedAt: expect.any(String), published: false, publish: null }]);
    expect((await readPackDraft(me, id)).document).toBe(PACK);
    expect((await readPackDraft(me, id)).takenFrom).toEqual({});
    const next = named("Büro Süd");
    await replacePackDraft(me, id, next);
    expect((await readPackDraft(me, id)).document).toBe(next);
    expect((await listPackDrafts(me))[0].name).toBe("Büro Süd");
    await deletePackDraft(me, id);
    expect(await listPackDrafts(me)).toEqual([]);
    await expect(readPackDraft(me, id)).rejects.toThrow(Forbidden);
    await expect(deletePackDraft(me, id)).rejects.toThrow(Forbidden);
  });

  it("is listed from its name and version, without its document being read", async () => {
    const w = await ws();
    const me = w.actor(await w.person("member"), "member");
    const { id } = await createPackDraft(me, PACK);
    let listed: unknown;
    const requests = await asked(async () => { listed = await listPackDrafts(me); });
    expect(listed).toEqual([{ id, name: NAME, version: VERSION, fromGithub: false, updatedAt: expect.any(String), published: false, publish: null }]);
    const reads = requests.filter((r) => r.url.pathname.endsWith("/pack_drafts"));
    expect(reads.map((r) => r.url.searchParams.get("select")?.replace(/ /g, ""))).toEqual(["id,name,version,github_address,publishing,publish_status,updated_at"]);
  });

  it("is stored sealed with the Workspace Key", async () => {
    const w = await ws();
    await createPackDraft(w.actor(await w.person("member"), "member"), named("Marker words"));
    const [row] = await rows(w.id);
    expect(isSealed(row.document as string)).toBe(true);
    expect(row.document).not.toContain("Marker");
    expect(isSealed(row.name as string)).toBe(true);
    expect(row.name).not.toContain("Marker");
    expect(row.version).toBe(VERSION);
  });

  it("written in clear before the Installation had a key is sealed by the job, however long, and reads the same", async () => {
    const w = await ws();
    const me = w.actor(await w.person("member"), "member");
    const key = process.env.ZIFFR_SECRETS_KEY;
    delete process.env.ZIFFR_SECRETS_KEY;
    const long = padded(PACK_DRAFT_LIMITS.bytes);
    const { id } = await createPackDraft(me, long);
    expect((await rows(w.id))[0]).toMatchObject({ document: long, name: NAME });
    process.env.ZIFFR_SECRETS_KEY = key;
    forgetWorkspaceKey(w.id);
    const run = await reencryptionJob({ only: [w.id] });
    expect(run.errors).toBe(0);
    const [row] = await rows(w.id);
    expect(isSealed(row.document as string)).toBe(true);
    expect(isSealed(row.name as string)).toBe(true);
    expect((await readPackDraft(me, id)).document).toBe(long);
    expect((await listPackDrafts(me))[0].name).toBe(NAME);
  });

  it("is sealed and checked off by the job a few rows at a time", async () => {
    const w = await ws();
    const me = w.actor(await w.person("member"), "member");
    const key = process.env.ZIFFR_SECRETS_KEY;
    delete process.env.ZIFFR_SECRETS_KEY;
    for (let i = 0; i < 12; i++) await createPackDraft(me, PACK);
    process.env.ZIFFR_SECRETS_KEY = key;
    forgetWorkspaceKey(w.id);
    let errors = -1;
    const requests = await asked(async () => { errors = (await reencryptionJob({ only: [w.id] })).errors; });
    expect(errors).toBe(0);
    const batches = requests.filter((r) => r.url.pathname.endsWith("/rpc/seal_candidates")).map((r) => JSON.parse(r.body) as { p_table: string; p_limit: number }).filter((b) => b.p_table === "pack_drafts");
    // Twelve rows in fives: at least three reads, none for more.
    expect(batches.length).toBeGreaterThanOrEqual(3);
    expect([...new Set(batches.map((b) => b.p_limit))]).toEqual([5]);
    // The check that every sealed value opens reads as few: at least three pages for each of the two columns that hold something.
    const checks = requests.filter((r) => r.url.pathname.endsWith("/pack_drafts") && r.url.searchParams.has("limit"));
    expect(checks.length).toBeGreaterThanOrEqual(6);
    expect([...new Set(checks.map((r) => r.url.searchParams.get("limit")))]).toEqual(["5"]);
    for (const row of await rows(w.id)) expect([isSealed(row.document as string), isSealed(row.name as string)]).toEqual([true, true]);
    const { data: progress } = await db().from("workspace_seal_progress").select("column_name, unopenable, done_at").eq("workspace_id", w.id).eq("table_name", "pack_drafts").order("column_name").throwOnError();
    expect(progress!.map((p) => [p.column_name, p.unopenable, p.done_at !== null])).toEqual([["document", 0, true], ["flows", 0, true], ["github_address", 0, true], ["name", 0, true], ["publish_status", 0, true], ["publishing", 0, true]]);
  });
});

describe("who sees nothing and changes nothing", () => {
  it("is everyone but the creator: an Owner, an Admin and another Member of the same Workspace", async () => {
    const w = await ws();
    const creator = w.actor(await w.person("member"), "member");
    const { id } = await createPackDraft(creator, PACK);
    const before = await rows(w.id);
    for (const role of ["owner", "admin", "member"] as const) {
      const other = w.actor(await w.person(role), role);
      expect(await listPackDrafts(other)).toEqual([]);
      await expect(readPackDraft(other, id)).rejects.toThrow(Forbidden);
      await expect(replacePackDraft(other, id, named("Taken over"))).rejects.toThrow(Forbidden);
      await expect(deletePackDraft(other, id)).rejects.toThrow(Forbidden);
    }
    expect(await rows(w.id)).toEqual(before);
  });

  it("is a Guest, also the creator once they are one, and an Access Key of the creator", async () => {
    const w = await ws();
    const creatorId = await w.person("member");
    const { id } = await createPackDraft(w.actor(creatorId, "member"), PACK);
    const before = await rows(w.id);
    const guest = w.actor(await w.person("guest"), "guest");
    const demoted = w.actor(creatorId, "guest");
    const key = { ...w.actor(creatorId, "member"), key: { id: 1, scopes: ["read", "write"] } } as unknown as Actor;
    for (const actor of [guest, demoted, key]) {
      for (const op of everything(actor, id)) await expect(op()).rejects.toThrow(Forbidden);
    }
    expect(await rows(w.id)).toEqual(before);
  });

  it("is another Workspace, also for the creator's own person there", async () => {
    const w = await ws();
    const other = await ws();
    const creatorId = await w.person("member");
    const { id } = await createPackDraft(w.actor(creatorId, "member"), PACK);
    const before = await rows(w.id);
    await db().from("memberships").insert({ workspace_id: other.id, user_id: creatorId, role: "owner" }).throwOnError();
    for (const actor of [other.actor(creatorId, "owner"), other.actor(await other.person("owner"), "owner")]) {
      expect(await listPackDrafts(actor)).toEqual([]);
      await expect(readPackDraft(actor, id)).rejects.toThrow(Forbidden);
      await expect(replacePackDraft(actor, id, named("Taken over"))).rejects.toThrow(Forbidden);
      await expect(deletePackDraft(actor, id)).rejects.toThrow(Forbidden);
    }
    expect(await rows(w.id)).toEqual(before);
  });

  it("is anyone while the switch is off", async () => {
    const w = await ws();
    const me = w.actor(await w.person("owner"), "owner");
    const { id } = await createPackDraft(me, PACK);
    for (const value of [undefined, "", "0", "false"]) {
      if (value === undefined) delete process.env.ZIFFR_PACK_DRAFTS; else process.env.ZIFFR_PACK_DRAFTS = value;
      for (const op of everything(me, id)) await expect(op()).rejects.toThrow(Forbidden);
    }
    expect((await rows(w.id)).map((r) => r.id)).toEqual([id]);
  });

  it("is anyone in the demo, in the core and in the database", async () => {
    const actor: Actor = { personId: "sara", workspaceId: DEMO_WORKSPACE_ID, role: "owner" };
    for (const op of everything(actor, "00000000-0000-4000-8000-000000000000")) await expect(op()).rejects.toThrow(DemoReadOnly);
    const w = await ws();
    const person = await w.person("owner");
    const row = { id: crypto.randomUUID(), workspace_id: DEMO_WORKSPACE_ID, person_id: person, document: PACK };
    await expect(async () => db().from("pack_drafts").insert(row).throwOnError()).rejects.toThrow(DemoReadOnly);
    expect(await rows(DEMO_WORKSPACE_ID)).toEqual([]);
  });

  it("is refused an id that is no id, without asking the database", async () => {
    const w = await ws();
    const me = w.actor(await w.person("owner"), "owner");
    for (const id of ["", "1", "x,person_id.neq.y", null as unknown as string]) await expect(readPackDraft(me, id)).rejects.toThrow(Forbidden);
  });
});

describe("the limits", () => {
  it("take exactly 1 MiB and refuse a byte more, counted in bytes", async () => {
    const w = await ws();
    const me = w.actor(await w.person("member"), "member");
    const { id } = await createPackDraft(me, padded(PACK_DRAFT_LIMITS.bytes));
    for (const long of [padded(PACK_DRAFT_LIMITS.bytes + 1), named("é".repeat(PACK_DRAFT_LIMITS.bytes / 2 + 1))]) {
      await expect(createPackDraft(me, long)).rejects.toThrow("at most 1 MiB");
      await expect(replacePackDraft(me, id, long)).rejects.toThrow("at most 1 MiB");
    }
    expect(await rows(w.id)).toHaveLength(1);
  });

  it("keep only what passes the Pack's checks", async () => {
    const w = await ws();
    const me = w.actor(await w.person("member"), "member");
    const { id } = await createPackDraft(me, PACK);
    const before = await rows(w.id);
    for (const bad of ["", "not json", "{}", named(""), PACK.replace("{", "{\"extra\": 1,"), 7 as unknown as string]) {
      await expect(createPackDraft(me, bad)).rejects.toThrow(Refused);
      await expect(replacePackDraft(me, id, bad)).rejects.toThrow(Refused);
    }
    // A lone half of a surrogate pair written as it is, not escaped.
    await expect(createPackDraft(me, PACK.replace(NAME, `${NAME}\ud800`))).rejects.toThrow("no text");
    expect(await rows(w.id)).toEqual(before);
  });

  it("let a person have 20 drafts over all their Workspaces, also when sent together", async () => {
    const w = await ws();
    const other = await ws();
    const personId = await w.person("member");
    await db().from("memberships").insert({ workspace_id: other.id, user_id: personId, role: "member" }).throwOnError();
    const me = w.actor(personId, "member");
    const there = other.actor(personId, "member");
    const made: string[] = [];
    for (let i = 0; i < PACK_DRAFT_LIMITS.perPerson - 1; i++) made.push((await createPackDraft(i < 5 ? there : me, PACK)).id);
    const together = await Promise.allSettled([createPackDraft(me, PACK), createPackDraft(there, PACK), createPackDraft(me, PACK)]);
    expect(together.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of together) if (r.status === "rejected") expect((r.reason as Error).message).toContain("the most one person may have");
    await expect(createPackDraft(me, PACK)).rejects.toThrow(Refused);
    // Another person is not held to this one's count, and a deleted draft makes room.
    await createPackDraft(w.actor(await w.person("member"), "member"), PACK);
    await deletePackDraft(there, made[0]);
    await createPackDraft(me, PACK);
  });
});

describe("what takes a draft with it", () => {
  it("is the end of the creator's membership of that Workspace, and a new invitation brings none back", async () => {
    const w = await ws();
    const other = await ws();
    const gone = await w.person("member");
    const stays = await w.person("member");
    await db().from("memberships").insert({ workspace_id: other.id, user_id: gone, role: "member" }).throwOnError();
    const before = w.actor(gone, "member");
    const { id } = await createPackDraft(before, PACK);
    const { id: theirs } = await createPackDraft(w.actor(stays, "member"), PACK);
    const { id: elsewhere } = await createPackDraft(other.actor(gone, "member"), PACK);
    await removeMember(w.actor(await w.person("owner"), "owner"), gone, stays);
    expect((await rows(w.id)).map((r) => r.id)).toEqual([theirs]);
    expect((await rows(other.id)).map((r) => r.id)).toEqual([elsewhere]);
    // A request that began before the removal writes nothing.
    await expect(createPackDraft(before, PACK)).rejects.toThrow(Forbidden);
    await expect(replacePackDraft(before, id, PACK)).rejects.toThrow(Forbidden);
    await db().from("memberships").insert({ workspace_id: w.id, user_id: gone, role: "member" }).throwOnError();
    expect(await listPackDrafts(before)).toEqual([]);
    await expect(readPackDraft(before, id)).rejects.toThrow(Forbidden);
    expect((await rows(w.id)).map((r) => r.id)).toEqual([theirs]);
  });

  it("is not a change to Guest, which hides it until the creator is a Member again", async () => {
    const w = await ws();
    const personId = await w.person("member");
    const me = w.actor(personId, "member");
    const owner = w.actor(await w.person("owner"), "owner");
    const { id } = await createPackDraft(me, PACK);
    const before = await rows(w.id);
    await setRole(owner, personId, "guest");
    await expect(listPackDrafts(w.actor(personId, "guest"))).rejects.toThrow(Forbidden);
    // Also a request that began while they were a Member makes no further draft.
    await expect(createPackDraft(me, PACK)).rejects.toThrow(Forbidden);
    expect(await rows(w.id)).toEqual(before);
    await setRole(owner, personId, "member");
    expect((await listPackDrafts(me)).map((d) => d.id)).toEqual([id]);
    expect((await readPackDraft(me, id)).document).toBe(PACK);
  });

  it("is the deletion of its creator's person and of its Workspace, and nobody else's", async () => {
    const w = await ws();
    const gone = await w.person("member");
    const stays = await w.person("member");
    await createPackDraft(w.actor(gone, "member"), PACK);
    const { id } = await createPackDraft(w.actor(stays, "member"), PACK);
    await db().from("memberships").delete().eq("user_id", gone).throwOnError();
    await db().from("profiles").delete().eq("id", gone).throwOnError();
    expect((await rows(w.id)).map((r) => r.id)).toEqual([id]);
    await w.cleanup();
    expect(await rows(w.id)).toEqual([]);
  });
});
