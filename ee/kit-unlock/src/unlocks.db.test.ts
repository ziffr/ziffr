// Unlock Number and Unlock Code against the real database: one number per kit and Workspace, only Owners and Admins of
// that Workspace, only a genuine code for that number. The signing key is made here and swapped in for the shipped list.
import { sign } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@ziffr/core/db";
import { workspace } from "@ziffr/core/test/db-fixtures";
import { enterUnlockCode, kitUnlock, reopenKits } from "./unlocks";

const test = await vi.hoisted(async () => (await import("node:crypto")).generateKeyPairSync("ed25519"));
vi.mock("./unlock-keys", () => ({ UNLOCK_KEYS: [{ kid: "t1", publicKey: test.publicKey.export({ format: "jwk" }).x }] }));

const KIT = "acme/crm";
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

async function withKit() {
  const w = await workspace("Unlock");
  cleanups.push(w.cleanup);
  const owner = w.actor(await w.person("owner"));
  await db().from("pack_installs").insert({ workspace_id: w.id, pack_id: KIT, version: "1.0.0", source: "upload", manifest: {}, license: "MIT", installed_by: owner.personId }).throwOnError();
  return { w, owner };
}
const code = (n: string, e?: string) => {
  const p = Buffer.from(JSON.stringify({ n, k: KIT, e })).toString("base64url");
  return `ZU1.t1.${p}.${sign(null, Buffer.from(`ziffr-unlock-v1.t1.${p}`), test.privateKey).toString("base64url")}`;
};

describe("Unlock Number and Unlock Code", () => {
  it("gives one number per kit and Workspace, and unlocks with a code for that number only", async () => {
    const a = await withKit();
    const b = await withKit();
    const first = await kitUnlock(a.owner, KIT);
    expect(first).toMatchObject({ unlocked: false, endsOn: null });
    expect((await kitUnlock(a.owner, KIT)).number).toBe(first.number);
    const other = await kitUnlock(b.owner, KIT);
    expect(other.number).not.toBe(first.number);
    await expect(enterUnlockCode(b.owner, KIT, code(first.number))).rejects.toThrow("different unlock number");
    await expect(enterUnlockCode(a.owner, KIT, code(first.number, "2000-01-01"))).rejects.toThrow("has ended");
    const ws = a.owner.workspaceId;
    await db().from("kit_terms").insert({ workspace_id: ws, pack_id: KIT, name: "CRM", trial_last_day: "2000-01-01", open_until: "2000-01-01" }).throwOnError();
    expect((await kitUnlock(a.owner, KIT)).unlocked).toBe(false);
    expect(await enterUnlockCode(a.owner, KIT, code(first.number, "2999-12-31"))).toEqual({ number: first.number, unlocked: true, endsOn: "2999-12-31" });
    expect((await db().from("kit_terms").select("open_until, unlocked").eq("workspace_id", ws).single().throwOnError()).data).toEqual({ open_until: "2999-12-31", unlocked: true });
    expect((await kitUnlock(a.owner, KIT)).unlocked).toBe(true);
    expect((await kitUnlock(b.owner, KIT)).unlocked).toBe(false);
  });

  it("gives the Workspaces of one installed Kit Solution one number, and a code entered in one unlocks all", async () => {
    const a = await withKit();
    const b = await withKit();
    const solution = (await db().from("solution_installs").insert({ workspace_id: a.w.id, pack_id: KIT, version: "1.0.0", name: "Kit", state: "installed" }).select("id").single().throwOnError()).data!;
    cleanups.unshift(async () => { await db().from("solution_installs").delete().eq("id", solution.id); });
    await db().from("solution_workspaces").insert([a, b].map((x, i) => ({ solution_id: solution.id, workspace_id: x.w.id, kit_key: `k${i}` }))).throwOnError();
    const { number } = await kitUnlock(a.owner, KIT);
    expect((await kitUnlock(b.owner, KIT)).number).toBe(number);
    await enterUnlockCode(b.owner, KIT, code(number));
    expect((await kitUnlock(a.owner, KIT)).unlocked).toBe(true);
  });

  it("unlocks a moved Workspace only when the code it carries verifies", async () => {
    const a = await withKit();
    const ws = a.owner.workspaceId;
    const { number } = await kitUnlock(a.owner, KIT);
    await db().from("kit_terms").insert({ workspace_id: ws, pack_id: KIT, name: "CRM", trial_last_day: "2000-01-01", open_until: "2000-01-01" }).throwOnError();
    const held = async () => (await db().from("kit_terms").select("unlocked").eq("workspace_id", ws).single().throwOnError()).data!.unlocked;
    await db().from("kit_unlocks").update({ code: `${code(number).slice(0, -4)}AAAA` }).eq("number", number).throwOnError();
    await reopenKits(ws);
    expect(await held()).toBe(false);
    await db().from("kit_unlocks").update({ code: code(number) }).eq("number", number).throwOnError();
    await reopenKits(ws);
    expect(await held()).toBe(true);
  });

  it("is only for the Owner or an Admin, without an Access Key, and only for an installed kit", async () => {
    const a = await withKit();
    await expect(kitUnlock({ ...a.owner, role: "member" }, KIT)).rejects.toThrow("Only Owners and Admins");
    await expect(enterUnlockCode({ ...a.owner, key: { id: 1 } } as unknown as typeof a.owner, KIT, "x")).rejects.toThrow();
    await expect(kitUnlock(a.owner, "acme/none")).rejects.toThrow("not installed");
  });

  it("never changes the number or the kit of a row", async () => {
    const a = await withKit();
    const { number } = await kitUnlock(a.owner, KIT);
    for (const change of [{ number: "ZF-2222-3333-4444-5555" }, { kit_id: "acme/other" }]) {
      const { error } = await db().from("kit_unlocks").update(change).eq("number", number);
      expect(error?.message).toContain("cannot be changed");
    }
    expect((await kitUnlock(a.owner, KIT)).number).toBe(number);
  });

  it("unlocks nothing with a stored code changed by hand, and the number goes with its Workspace", async () => {
    const a = await withKit();
    const { number } = await kitUnlock(a.owner, KIT);
    await db().from("kit_unlocks").update({ code: "ZU1.t1.forged" }).eq("number", number).throwOnError();
    expect((await kitUnlock(a.owner, KIT)).unlocked).toBe(false);
    for (const c of cleanups.splice(0)) await c();
    expect((await db().from("kit_unlocks").select("id").eq("number", number).throwOnError()).data).toEqual([]);
  });
});
