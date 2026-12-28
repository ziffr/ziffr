// Testing a Pack in the Practice Workspace, and the Developer tools switch, against the database (GLOSSARY: Developer
// tools, Practice Workspace).
import { randomBytes } from "node:crypto";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { bundledPacks } from "./included-packs";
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
  cleanups.push(w.cleanup);
  const owner = w.actor(await w.person("owner", { email: `o-${w.id}@pack-test.test` }));
  const member = w.actor(await w.person("member", { signIn: true }));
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
  it("names the mistakes of a file and refuses Guests", async () => {
    const w = await space();
    expect((await testPack(w.member, "{}")).problems.length).toBeGreaterThan(0);
    await expect(testPack({ ...w.member, role: "guest" }, "{}")).rejects.toThrow(Forbidden);
  });
});
