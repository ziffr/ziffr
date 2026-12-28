// Checking a Starter Kit file, and the Developer tools switch, against the database (GLOSSARY: Developer tools, Pack).
import { describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { bundledPacks } from "./included-packs";
import { checkPackFile } from "./pack-check";
import { myDeveloperTools, setMyDeveloperTools } from "./profile";
import { workspace } from "./test/db-fixtures";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

describe("Developer tools", () => {
  it("is off until the person switches it on, only for themselves, and not for Guests", async () => {
    const w = await workspace();
    const owner = w.actor(await w.person("owner", { email: `o-${w.id}@pack-check.test` }));
    const member = w.actor(await w.person("member", { signIn: true }));
    expect(await myDeveloperTools(owner)).toBe(false);
    await setMyDeveloperTools(member, true);
    expect(await myDeveloperTools(member)).toBe(true);
    expect(await myDeveloperTools(owner)).toBe(false);
    await expect(setMyDeveloperTools({ ...member, role: "guest" }, true)).rejects.toThrow(Forbidden);
    await expect(setMyDeveloperTools(member, "yes")).rejects.toThrow();
    await w.cleanup();
  });
});

describe("checking a Starter Kit file", () => {
  it("says what it brings, writes nothing, names mistakes and refuses Guests", async () => {
    const w = await workspace();
    const member = w.actor(await w.person("member", { signIn: true }));
    const text = [...bundledPacks().values()][0].text;
    const res = await checkPackFile(member, text);
    expect(res.problems).toEqual([]);
    expect(res.overview!.numbers.length).toBeGreaterThan(0);
    for (const table of ["pack_installs", "metrics"] as const) {
      const { count } = await db().from(table).select("id", { count: "exact", head: true }).eq("workspace_id", member.workspaceId);
      expect(count).toBe(0);
    }
    expect((await checkPackFile(member, "{}")).problems.length).toBeGreaterThan(0);
    await expect(checkPackFile({ ...member, role: "guest" }, text)).rejects.toThrow(Forbidden);
    await w.cleanup();
  });
});
