// Deleting a Workspace on request (spec 0084 B10; GLOSSARY: Workspace Deletion Request), against the real database: who may ask,
// the typed name and its cap, the seven days that nothing shortens, cancel, and the run that decides again.
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { cancelWorkspaceDeletion, DELETION_NAME_TRIES_PER_HOUR, deleteWorkspaceNow, requestWorkspaceDeletion, requestWorkspaceDeletionAsAdmin, runDueWorkspaceDeletions, runWorkspaceDeletion, sameTypedName, workspaceDeletionNotice } from "./workspace-deletion-request";
import { installationAdmin, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
async function ws(name = "Acme Ltd") { const w = await workspace(name); cleanups.push(w.cleanup); return w; }
const row = async (id: string) => (await db().from("workspace_deletions").select("*").eq("workspace_id", id).maybeSingle()).data;
const due = (id: string) => db().from("workspace_deletions").update({ requested_at: new Date(Date.now() - 8 * 86_400_000).toISOString(), run_at: new Date(Date.now() - 1000).toISOString() }).eq("workspace_id", id).throwOnError();

describe("sameTypedName", () => {
  it("is exact apart from the ends", () => {
    expect(sameTypedName(" Acme Ltd ", "Acme Ltd")).toBe(true);
    expect(sameTypedName("acme ltd", "Acme Ltd")).toBe(false);
    expect(sameTypedName(5, "Acme Ltd")).toBe(false);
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

  it("ends the request instead of deleting a Workspace with a paid plan", async () => {
    const w = await ws(); const owner = await w.person("owner");
    await requestWorkspaceDeletion(w.actor(owner), "Acme Ltd");
    await db().from("workspace_limits").upsert({ workspace_id: w.id, set_by: "cloud" }).throwOnError();
    await due(w.id);
    expect(await runWorkspaceDeletion(w.id)).toBe("refused");
    expect(await row(w.id)).toBeNull();
    expect((await db().from("workspaces").select("id").eq("id", w.id).maybeSingle()).data).not.toBeNull();
  });

  it("the database step itself refuses a paid plan, under its lock", async () => {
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

describe("an Owner's Delete now", () => {
  const there = async (id: string) => !!(await db().from("workspaces").select("id").eq("id", id).maybeSingle()).data;

  it("is refused for an Admin, a key, a wrong name, a paid plan and, in the database, anyone but an Owner", async () => {
    const w = await ws(); const owner = await w.person("owner"); const admin = await w.person("admin");
    await expect(deleteWorkspaceNow(w.actor(admin, "admin"), "Acme Ltd")).rejects.toThrow(/Only an Owner/);
    await expect(deleteWorkspaceNow({ ...w.actor(owner), key: { id: 1 } } as unknown as Parameters<typeof deleteWorkspaceNow>[0], "Acme Ltd")).rejects.toThrow();
    await expect(deleteWorkspaceNow(w.actor(owner), "acme ltd")).rejects.toThrow(/exactly/);
    expect((await db().rpc("delete_workspace_now", { p_workspace: w.id, p_person: admin })).data).toBe(false);
    await db().from("workspace_limits").upsert({ workspace_id: w.id, set_by: "cloud" }).throwOnError();
    await expect(deleteWorkspaceNow(w.actor(owner), "Acme Ltd")).rejects.toThrow(/paid plan/);
    expect((await db().rpc("delete_workspace_now", { p_workspace: w.id, p_person: owner })).data).toBe(false);
    expect(await there(w.id)).toBe(true);
  });

  it("shares the cap on wrong names", async () => {
    const w = await ws(); const owner = await w.person("owner");
    for (let i = 0; i < DELETION_NAME_TRIES_PER_HOUR; i++) await expect(requestWorkspaceDeletion(w.actor(owner), "nope")).rejects.toThrow(/exactly/);
    await expect(deleteWorkspaceNow(w.actor(owner), "Acme Ltd")).rejects.toThrow(/Too many/);
    expect(await there(w.id)).toBe(true);
  });

  it("deletes at once, even while a request waits; keeps accounts and the id in the audit, never the name", async () => {
    const w = await ws("Secret Name Inc"); const o1 = await w.person("owner"); const o2 = await w.person("owner"); const m = await w.person("member");
    const addresses = new Map([o1, o2, m].map((id) => [id, `${id}@example.test`]));
    for (const [id, email] of addresses) await db().from("profiles").update({ email }).eq("id", id).throwOnError();
    await requestWorkspaceDeletion(w.actor(o1), "Secret Name Inc");
    vi.stubEnv("ZIFFR_SMTP_URL", "smtp://127.0.0.1:55425");
    vi.stubEnv("ZIFFR_MAIL_FROM", "Ziffr <ziffr@example.test>");
    vi.stubEnv("ZIFFR_SITE_URL", "https://ziffr.example.test");
    const sent: { to: string; text: string }[] = [];
    await deleteWorkspaceNow(w.actor(o2), " Secret Name Inc ", async (mail) => { sent.push(mail); return { messageId: "x" }; });
    vi.unstubAllEnvs();
    // Only the other Owner: not the one who deleted, and not a Member.
    expect(sent.map((s) => s.to)).toEqual([addresses.get(o1)]);
    expect(sent[0].text).toMatch(/has just deleted it/);
    expect(await there(w.id)).toBe(false);
    expect(await row(w.id)).toBeNull();
    for (const person of [o1, o2, m]) expect((await db().from("profiles").select("id").eq("id", person).maybeSingle()).data).not.toBeNull();
    const { data: audit } = await db().from("installation_audit_events").select("*").eq("subject", w.id);
    expect(JSON.stringify(audit)).not.toContain("Secret Name");
    expect((audit ?? []).map((a) => a.kind)).toEqual(expect.arrayContaining(["workspace.key_destroyed", "workspace.deleted_now"]));
    expect((audit ?? []).find((a) => a.kind === "workspace.deleted_now")).toMatchObject({ actor_id: o2 });
  });
});

describe("the email about a request", () => {
  const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:55424";
  afterEach(() => { vi.unstubAllEnvs(); });

  it("goes to every Owner at once where email is set up, and stays in the Outbox where it is not", async () => {
    const w = await ws(); const o1 = await w.person("owner"); const o2 = await w.person("owner");
    const addresses = [o1, o2].map((id) => `${id}@example.test`);
    for (const [i, id] of [o1, o2].entries()) await db().from("profiles").update({ email: addresses[i] }).eq("id", id).throwOnError();
    const states = async () => (await db().from("deliveries").select("mail_state").eq("workspace_id", w.id)).data?.map((d) => d.mail_state);

    vi.stubEnv("ZIFFR_SMTP_URL", "");
    await requestWorkspaceDeletion(w.actor(o1), "Acme Ltd");
    expect(await states()).toEqual(["outbox", "outbox"]);
    await cancelWorkspaceDeletion(w.actor(o1));
    await db().from("deliveries").delete().eq("workspace_id", w.id).throwOnError();

    vi.stubEnv("ZIFFR_SMTP_URL", process.env.TEST_SMTP_URL ?? "smtp://127.0.0.1:55425");
    vi.stubEnv("ZIFFR_MAIL_FROM", "Ziffr <ziffr@example.test>");
    vi.stubEnv("ZIFFR_SITE_URL", "https://ziffr.example.test");
    await requestWorkspaceDeletion(w.actor(o1), "Acme Ltd");
    expect(await states()).toEqual(["sent", "sent"]);
    for (const to of addresses) {
      const found = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
      const { messages } = (await found.json()) as { messages: { Subject: string }[] };
      expect(messages.map((m) => m.Subject)).toEqual(["Your Ziffr Workspace will be deleted"]);
    }
  });
});
