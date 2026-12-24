// Stage (spec 0136): only an Owner sets it, only listed values, every member reads it, and a change is in the Audit Log.
import { createClient } from "@supabase/supabase-js";
import { afterAll, describe, expect, it } from "vitest";
import { Forbidden, type Actor } from "./actor";
import { db } from "./db";
import { featureAccess, FeatureUnavailable, setCloudFeatureAccount, setCloudFeatureSize } from "./feature-access";
import { exportWorkspace } from "./workspace-export";
import { readWorkspaceExportAll } from "./workspace-export-file";
import { setWorkspaceStage, workspaceStage } from "./workspace-settings";

const cleanups: (() => Promise<unknown>)[] = [];
afterAll(async () => { for (const c of cleanups) await c(); });

async function workspaceWithOwner() {
  const personId = `t-${crypto.randomUUID()}`;
  await db().from("profiles").insert({ id: personId, name: "Stage owner", role: "", color: "#000", email: null, slack_handle: null }).throwOnError();
  const { data } = await db().from("workspaces").insert({ name: `stage ${Date.now()}` }).select("id").single().throwOnError();
  const workspaceId = data!.id as string;
  await db().from("memberships").insert({ workspace_id: workspaceId, user_id: personId, role: "owner" }).throwOnError();
  cleanups.push(async () => { await db().from("workspaces").delete().eq("id", workspaceId); await db().from("profiles").delete().eq("id", personId); });
  return { workspaceId, personId, role: "owner" } as Actor;
}

describe("the Stage of a Workspace", () => {
  it("is none at first, and an Owner sets and clears it, with an audit entry", async () => {
    const owner = await workspaceWithOwner();
    expect(await workspaceStage(owner)).toBeNull();
    await setWorkspaceStage(owner, "test");
    expect(await workspaceStage(owner)).toBe("test");
    await setWorkspaceStage(owner, null);
    expect(await workspaceStage(owner)).toBeNull();
    const { data } = await db().from("audit_events").select("kind").eq("workspace_id", owner.workspaceId).eq("kind", "workspace.stage_changed").throwOnError();
    expect(data).toHaveLength(2);
  });

  it("refuses everyone but an Owner, and any other value", async () => {
    const owner = await workspaceWithOwner();
    for (const role of ["admin", "member", "guest"] as const) await expect(setWorkspaceStage({ ...owner, role }, "live")).rejects.toBeInstanceOf(Forbidden);
    await expect(setWorkspaceStage(owner, "production")).rejects.toThrow(/Build, Test, Live/);
    await expect(setWorkspaceStage(owner, undefined)).rejects.toThrow(/Build, Test, Live/);
    expect(await workspaceStage(owner)).toBeNull();
  });

  it("is a label in the Workspace Export", async () => {
    const owner = await workspaceWithOwner();
    await setWorkspaceStage(owner, "build");
    // An export asks for a fresh sign-in.
    const email = `auth-${crypto.randomUUID().slice(0, 8)}@example.test`;
    const password = `pw-${crypto.randomUUID()}`;
    const { data } = await db().auth.admin.createUser({ email, password, email_confirm: true });
    await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", owner.personId).throwOnError();
    const client = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    expect((await client.auth.signInWithPassword({ email, password })).error).toBeNull();
    const file = await exportWorkspace(owner, {});
    const chunks: Uint8Array[] = [];
    for await (const c of file.stream) chunks.push(c);
    const [header] = await readWorkspaceExportAll(Buffer.concat(chunks));
    expect(header!.record).toMatchObject({ kind: "header", workspace: { stage: "build" } });
  });

  it("needs Promotion to be set where the plan decides, never to be taken away", async () => {
    const owner = await workspaceWithOwner();
    await setWorkspaceStage(owner, "live");
    const before = process.env.ZIFFR_CLOUD_KEY;
    const size = `stage ${crypto.randomUUID().slice(0, 8)}`;
    process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
    try {
      await expect(setWorkspaceStage(owner, "test")).rejects.toBeInstanceOf(FeatureUnavailable);
      expect(await setWorkspaceStage(owner, null)).toBeNull();
      await setCloudFeatureSize({ cloud: true }, { size, values: { promotion: true } });
      await setCloudFeatureAccount({ cloud: true }, { account: owner.personId, size, overrides: [] });
      await db().from("workspace_billing").upsert({ workspace_id: owner.workspaceId, billing_owner_id: owner.personId }).throwOnError();
      expect(await setWorkspaceStage(owner, "test")).toBe("test");
    } finally {
      if (before === undefined) delete process.env.ZIFFR_CLOUD_KEY; else process.env.ZIFFR_CLOUD_KEY = before;
      await db().from("feature_access_sizes").delete().eq("size", size);
    }
  });

  it("is part of a running trial, and no longer once it has ended", async () => {
    const owner = await workspaceWithOwner();
    const before = process.env.ZIFFR_CLOUD_KEY;
    process.env.ZIFFR_CLOUD_KEY = "k".repeat(40);
    try {
      await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 86_400_000).toISOString() }).eq("id", owner.workspaceId).throwOnError();
      expect(await featureAccess(owner, "promotion")).toMatchObject({ value: true, source: "trial" });
      expect(await setWorkspaceStage(owner, "test")).toBe("test");
      await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() - 1000).toISOString() }).eq("id", owner.workspaceId).throwOnError();
      expect(await featureAccess(owner, "promotion")).toMatchObject({ value: false, source: "trial" });
      await expect(setWorkspaceStage(owner, "live")).rejects.toBeInstanceOf(FeatureUnavailable);
    } finally {
      if (before === undefined) delete process.env.ZIFFR_CLOUD_KEY; else process.env.ZIFFR_CLOUD_KEY = before;
    }
  });
});
