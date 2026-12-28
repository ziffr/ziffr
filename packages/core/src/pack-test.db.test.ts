// Testing a Pack in the Practice Workspace, and the Developer tools switch, against the database (GLOSSARY: Developer
// tools, Practice Workspace).
import { randomBytes } from "node:crypto";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { bundledPacks } from "./included-packs";
import { db } from "./db";
import { installPackFile, listInstalledPacks } from "./packs";
import { practiceWorkspaceStatus } from "./practice-workspace";
import { createDerivedMetric } from "./derived-metrics";
import { listPackTestCopies, removePackTestCopy, testPack } from "./pack-test";
import { myDeveloperTools, setMyDeveloperTools } from "./profile";
import { getMetrics } from "./workspace-data";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

beforeAll(async () => {
  process.env.ZIFFR_SECRETS_KEY ??= randomBytes(32).toString("base64");
});
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function space() {
  const w = await workspace();
  const members: string[] = [];
  // A test makes a Practice Workspace for its member: it goes first, or the demo tests after it find a second Workspace.
  cleanups.push(async () => {
    for (const personId of members) {
      const own = await practiceWorkspaceStatus(personId);
      if (own) await db().rpc("delete_practice_workspace", { p_workspace: own.id, p_person: personId });
    }
    await w.cleanup();
  });
  const owner = w.actor(await w.person("owner", { email: `o-${w.id}@pack-test.test` }));
  const member = w.actor(await w.person("member", { signIn: true }));
  members.push(member.personId);
  return { owner, member };
}

describe("Developer tools", () => {
  it("is off until the person switches it on, only for themselves, and not for Guests", async () => {
    const w = await space();
    expect(await myDeveloperTools(w.owner)).toBe(false);
    await setMyDeveloperTools(w.member, true);
    expect(await myDeveloperTools(w.member)).toBe(true);
    expect(await myDeveloperTools(w.owner)).toBe(false);
    await expect(setMyDeveloperTools({ ...w.member, role: "guest" }, true)).rejects.toThrow(Forbidden);
    await expect(setMyDeveloperTools(w.member, "yes")).rejects.toThrow();
  });
});

describe("testing a Pack", () => {
  it("installs into the person's own Practice Workspace, leaves theirs alone, and removes the copy", async () => {
    const w = await space();
    const before = (await getMetrics(w.owner.workspaceId)).length;
    const text = [...bundledPacks().values()][0];
    const res = await testPack(w.member, text.text);
    expect(res.notes).toEqual([]);
    expect(res.problems).toEqual([]);
    expect(res.copy!.metrics).toBeGreaterThan(0);
    expect(res.workspaceId).not.toBe(w.member.workspaceId);
    expect((await getMetrics(w.owner.workspaceId)).length).toBe(before);
    await expect(removePackTestCopy(w.owner, res.copy!.installId)).rejects.toThrow();
    await removePackTestCopy(w.member, res.copy!.installId);
    expect((await listPackTestCopies(w.member)).copies).toEqual([]);
  });
  it("never touches a kit the person set up themselves under the same id", async () => {
    const w = await space();
    const text = [...bundledPacks().values()][0].text;
    const first = await testPack(w.member, text);
    await removePackTestCopy(w.member, first.copy!.installId);
    const practice = { personId: w.member.personId, workspaceId: (await practiceWorkspaceStatus(w.member.personId))!.id, role: "owner" as const };
    const own = await installPackFile(practice, text, { unsigned: true, assistantTexts: true });
    const res = await testPack(w.member, text);
    expect(res.copy).toBeNull();
    expect(res.problems.join()).toContain("set up outside a test");
    expect((await listPackTestCopies(w.member)).copies).toEqual([]);
    await expect(removePackTestCopy(w.member, own)).rejects.toThrow("not there");
    expect((await listInstalledPacks(practice)).map((p) => p.id)).toContain(own);
  });
  it("replaces its own earlier copy, and deletes nothing where a Metric of it is used elsewhere", async () => {
    const w = await space();
    const text = [...bundledPacks().values()][0].text;
    const first = await testPack(w.member, text);
    const second = await testPack(w.member, text);
    expect(second.problems).toEqual([]);
    expect((await listPackTestCopies(w.member)).copies.map((c) => c.installId)).toEqual([second.copy!.installId]);
    expect(second.copy!.installId).not.toBe(first.copy!.installId);
    const ws = second.workspaceId!;
    // The person builds on a Metric of the copy: a Metric of their own computed from it.
    const practice = { personId: w.member.personId, workspaceId: ws, role: "owner" as const };
    const { data: items } = await db().from("pack_setup_items").select("object_id").eq("workspace_id", ws).eq("kind", "metric");
    const copied = (await getMetrics(ws)).filter((m) => (items ?? []).some((i) => Number(i.object_id) === m.id) && !m.formula);
    await createDerivedMetric(practice, { name: "Twice mine", formula: `{${copied[0].slug}} * 2`, period: copied[0].period } as never);
    const count = (await getMetrics(ws)).length;
    const held = await testPack(w.member, text);
    expect(held.problems.join()).toContain("nothing was changed");
    await expect(removePackTestCopy(w.member, second.copy!.installId)).rejects.toThrow("computed from");
    expect((await getMetrics(ws)).length).toBe(count);
  });
  it("refuses a priced kit before anything happens", async () => {
    const w = await space();
    const priced = JSON.parse([...bundledPacks().values()][0].text);
    priced.price = "on_request";
    const res = await testPack(w.member, JSON.stringify(priced));
    expect(res.problems.join()).toContain("price");
    expect(await practiceWorkspaceStatus(w.member.personId)).toBeNull();
  });
  it("names the mistakes of a file and refuses Guests", async () => {
    const w = await space();
    expect((await testPack(w.member, "{}")).problems.length).toBeGreaterThan(0);
    await expect(testPack({ ...w.member, role: "guest" }, "{}")).rejects.toThrow(Forbidden);
  });
});
