// The server command that sets up Ziffr operations (GLOSSARY: Installation Admin, Usage Feed), against the real database.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { usageFillJob } from "./usage-set-up";
import type { UsageSetUpResult } from "./usage-server-set-up";
import { run } from "./usage-server-set-up-cli";

const emails: string[] = [];
const workspaces: string[] = [];
afterEach(async () => {
  delete process.env.ZIFFR_INSTALLATION_ADMINS;
  delete process.env.ZIFFR_ADMIN_MFA;
  for (const id of workspaces.splice(0)) await db().from("workspaces").delete().eq("id", id);
  for (const email of emails.splice(0)) {
    const { data } = await db().from("profiles").select("auth_user_id").eq("email", email).maybeSingle();
    await db().from("profiles").update({ auth_user_id: null }).eq("email", email);
    if (data?.auth_user_id) await db().auth.admin.deleteUser(data.auth_user_id);
  }
});

const address = () => { const a = `ops-${randomUUID().slice(0, 8)}@example.com`; emails.push(a); return a; };
const job = async () => { await usageFillJob(); return 200; };
async function setUp(args: string[]) {
  let out: UsageSetUpResult = {};
  const code = await run(args, (line) => { out = JSON.parse(line); }, job);
  if (out.workspace) workspaces.push(out.workspace.id);
  return { code, out };
}

describe("usage set-up on the server", () => {
  it("makes the account, Your Ziffr and the filled dashboard once for an admin the server names", async () => {
    const admin = address();
    process.env.ZIFFR_INSTALLATION_ADMINS = admin;
    const first = await setUp(["--admin", admin, "--check"]);
    expect(first.out.check).toEqual({ ok: true });
    expect(first.code).toBe(0);
    expect(first.out).toMatchObject({ account: { created: true }, workspace: { name: "Your Ziffr", created: true }, usage: { created: true, dashboardId: expect.any(Number) }, check: { ok: true } });
    const again = await setUp(["--admin", admin]);
    expect(again.out.account).toBeUndefined();
    expect(again.out).toMatchObject({ workspace: { id: first.out.workspace!.id, created: false }, usage: { created: false, dashboardId: first.out.usage!.dashboardId } });
    const { data: values } = await db().from("observations").select("id, metrics!inner(workspace_id)").eq("metrics.workspace_id", first.out.workspace!.id).limit(1);
    expect(values).toHaveLength(1);
  });

  it("refuses an address that is no Installation Admin, and makes nothing", async () => {
    const other = address();
    await expect(setUp(["--admin", other])).rejects.toThrow(/No person/);
    process.env.ZIFFR_INSTALLATION_ADMINS = address();
    await expect(setUp(["--admin", other])).rejects.toThrow();
    expect((await db().from("profiles").select("id").eq("email", other)).data).toHaveLength(0);
  });

  it("refuses where a second factor is required", async () => {
    const admin = address();
    process.env.ZIFFR_INSTALLATION_ADMINS = admin;
    process.env.ZIFFR_ADMIN_MFA = "required";
    await expect(setUp(["--admin", admin])).rejects.toThrow(/second factor/);
    expect((await db().from("profiles").select("id").eq("email", admin)).data).toHaveLength(0);
  });
});
