// Deleting a Workspace on request (spec 0084 B10; GLOSSARY: Workspace Deletion Request), against the real database: who may ask,
// the typed name and its cap, the seven days that nothing shortens, cancel, and the run that decides again.
import { afterEach, describe, expect, it } from "vitest";
import { db } from "./db";
import { cancelWorkspaceDeletion, DELETION_NAME_TRIES_PER_HOUR, requestWorkspaceDeletion, requestWorkspaceDeletionAsAdmin, runDueWorkspaceDeletions, runWorkspaceDeletion, workspaceDeletionNotice } from "./workspace-deletion-request";
import { typedNameMatches } from "./installation-typed-name";
import { installationAdmin, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws(name = "Acme Ltd") { const w = await workspace(name); cleanups.push(w.cleanup); return w; }
const row = async (id: string) => (await db().from("workspace_deletions").select("*").eq("workspace_id", id).maybeSingle()).data;
const due = (id: string) => db().from("workspace_deletions").update({ requested_at: new Date(Date.now() - 8 * 86_400_000).toISOString(), run_at: new Date(Date.now() - 1000).toISOString() }).eq("workspace_id", id).throwOnError();

describe("typedNameMatches", () => {
  it("is exact apart from the ends", () => {
    expect(typedNameMatches(" Acme Ltd ", "Acme Ltd")).toBe(true);
    expect(typedNameMatches("acme ltd", "Acme Ltd")).toBe(false);
    expect(typedNameMatches(5, "Acme Ltd")).toBe(false);
  });
});

describe("an Owner's request", () => {
  it("waits seven days, and only an Owner may ask", async () => {
    const w = await ws(); const owner = await w.person("owner"); const admin = await w.person("admin");
    await expect(requestWorkspaceDeletion(w.actor(admin, "admin"), "Acme Ltd")).rejects.toThrow(/Only an Owner/);
    await expect(requestWorkspaceDeletion(w.actor(owner), "Other")).rejects.toThrow(/exactly/);
    expect(await row(w.id)).toBeNull();
    const { runAt } = await requestWorkspaceDeletion(w.actor(owner), "Acme Ltd");
    const r = await row(w.id);
    expect(r).toMatchObject({ requested_by: owner, by_installation_admin: false });
    expect(new Date(runAt).getTime() - new Date(r!.requested_at as string).getTime()).toBeGreaterThanOrEqual(7 * 86_400_000 - 1000);
    await expect(requestWorkspaceDeletion(w.actor(owner), "Acme Ltd")).rejects.toThrow(/already waiting/);
    expect(await workspaceDeletionNotice(w.actor(admin, "admin"))).toMatchObject({ runAt });
    expect(await workspaceDeletionNotice(w.actor(await w.person("member"), "member"))).toBeNull();
  });

  it("cannot be shortened, even in the database", async () => {
    const w = await ws(); const owner = await w.person("owner");
    await requestWorkspaceDeletion(w.actor(owner), "Acme Ltd");
    const { error } = await db().from("workspace_deletions").update({ run_at: new Date().toISOString() }).eq("workspace_id", w.id);
    expect(error).not.toBeNull();
  });

  it("counts wrong names and stops after the cap", async () => {
    const w = await ws(); const owner = await w.person("owner");
    for (let i = 0; i < DELETION_NAME_TRIES_PER_HOUR; i++) await expect(requestWorkspaceDeletion(w.actor(owner), "nope")).rejects.toThrow(/exactly/);
    await expect(requestWorkspaceDeletion(w.actor(owner), "Acme Ltd")).rejects.toThrow(/Too many/);
  });

  it("any Owner cancels; an Admin or a Member may not", async () => {
    const w = await ws(); const o1 = await w.person("owner"); const o2 = await w.person("owner"); const m = await w.person("member"); const a = await w.person("admin");
    await requestWorkspaceDeletion(w.actor(o1), "Acme Ltd");
    await expect(cancelWorkspaceDeletion(w.actor(m, "member"))).rejects.toThrow();
    await expect(cancelWorkspaceDeletion(w.actor(a, "admin"))).rejects.toThrow(/Only Owners/);
    expect(await row(w.id)).not.toBeNull();
    await cancelWorkspaceDeletion(w.actor(o2));
    expect(await row(w.id)).toBeNull();
  });

  it("cancels even after a run started (it lapsed or failed), and refuses once the Workspace is gone", async () => {
    const w = await ws(); const owner = await w.person("owner");
    await requestWorkspaceDeletion(w.actor(owner), "Acme Ltd");
    await db().from("workspace_deletions").update({ run_started_at: new Date().toISOString() }).eq("workspace_id", w.id).throwOnError();
    await cancelWorkspaceDeletion(w.actor(owner));
    expect(await row(w.id)).toBeNull();
    expect(await runWorkspaceDeletion(w.id)).toBe("none");
    const { data } = await db().rpc("delete_requested_workspace", { p_workspace: w.id });
    expect(data).toBe(false);
  });
});

describe("an Installation Admin's request", () => {
  it("needs the name, and marks who asked", async () => {
    const w = await ws(); await w.person("owner");
    const a = await installationAdmin(); cleanups.push(a.cleanup);
    await expect(requestWorkspaceDeletionAsAdmin(a.actor, w.id, "wrong")).rejects.toThrow(/exactly/);
    await expect(requestWorkspaceDeletionAsAdmin(a.actor, "not-an-id", "x")).rejects.toThrow(/no such/);
    await requestWorkspaceDeletionAsAdmin(a.actor, w.id, "Acme Ltd");
    expect(await row(w.id)).toMatchObject({ by_installation_admin: true });
  });
});

describe("the run", () => {
  it("does nothing before the day, then deletes the Workspace, keeping its id in the audit and never its name", async () => {
    const w = await ws("Secret Name Inc"); const owner = await w.person("owner");
    await requestWorkspaceDeletion(w.actor(owner), "Secret Name Inc");
    expect(await runWorkspaceDeletion(w.id)).toBe("busy");
    await due(w.id);
    expect(await runWorkspaceDeletion(w.id)).toBe("deleted");
    expect((await db().from("profiles").select("id").eq("id", owner).maybeSingle()).data).not.toBeNull();
    expect((await db().from("workspaces").select("id").eq("id", w.id).maybeSingle()).data).toBeNull();
    const { data: audit } = await db().from("installation_audit_events").select("*").eq("subject", w.id);
    expect(JSON.stringify(audit)).not.toContain("Secret Name");
    expect((audit ?? []).some((a) => String(a.kind).startsWith("workspace.deleted"))).toBe(true);
  });

  it("ends the request instead of deleting a Workspace with a paid Size", async () => {
    const w = await ws(); const owner = await w.person("owner");
    await requestWorkspaceDeletion(w.actor(owner), "Acme Ltd");
    await db().from("workspace_limits").upsert({ workspace_id: w.id, set_by: "cloud" }).throwOnError();
    await due(w.id);
    expect(await runWorkspaceDeletion(w.id)).toBe("refused");
    expect(await row(w.id)).toBeNull();
    expect((await db().from("workspaces").select("id").eq("id", w.id).maybeSingle()).data).not.toBeNull();
  });

  it("the database step itself refuses a paid Size, under its lock", async () => {
    const w = await ws(); const owner = await w.person("owner");
    await requestWorkspaceDeletion(w.actor(owner), "Acme Ltd");
    await db().from("workspace_limits").upsert({ workspace_id: w.id, set_by: "cloud" }).throwOnError();
    await due(w.id);
    const { data } = await db().rpc("delete_requested_workspace", { p_workspace: w.id });
    expect(data).toBe(false);
    expect((await db().from("workspaces").select("id").eq("id", w.id).maybeSingle()).data).not.toBeNull();
  });

  it("the job runs every due request", async () => {
    const w = await ws(); const owner = await w.person("owner");
    await requestWorkspaceDeletion(w.actor(owner), "Acme Ltd");
    await due(w.id);
    const counts = await runDueWorkspaceDeletions();
    expect(counts.deleted).toBeGreaterThanOrEqual(1);
  });
});
