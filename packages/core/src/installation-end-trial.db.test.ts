// Ending a running trial by an Installation Admin against the real database (GLOSSARY: Trial Workspace, Installation
// Admin; spec 0084 ticket B9): only Installation Admins with a fresh code and the typed name, only a running trial
// without a plan, and the end is the trial's ordinary one.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Forbidden } from "./actor";
import { db } from "./db";
import { endTrial } from "./installation-workspaces";
import { installationAdmin, workspace } from "./test/db-fixtures";

const cleanups: (() => Promise<unknown>)[] = [];
let admin: Awaited<ReturnType<typeof installationAdmin>>;
const savedAdmins = process.env.ZIFFR_INSTALLATION_ADMINS;

beforeAll(async () => { delete process.env.ZIFFR_INSTALLATION_ADMINS; admin = await installationAdmin(); });
afterEach(async () => { vi.unstubAllEnvs(); delete process.env.ZIFFR_INSTALLATION_ADMINS; for (const c of cleanups.splice(0)) await c(); });
afterAll(async () => {
  await admin.cleanup();
  if (savedAdmins !== undefined) process.env.ZIFFR_INSTALLATION_ADMINS = savedAdmins;
});

const DAY = 86_400_000;
async function trial(name: string, endsInDays = 10) {
  const w = await workspace(name); cleanups.push(w.cleanup);
  await w.person("owner");
  await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + endsInDays * DAY).toISOString() }).eq("id", w.id);
  return w;
}
const row = async (id: string) => (await db().from("workspaces").select("trial_ends_at, trial_closed_at, trial_grace_days").eq("id", id).single()).data!;
const lines = async (id: string) => (await db().from("installation_audit_events").select("actor_id, kind, subject").eq("subject", id)).data ?? [];

describe("ending a trial now", () => {
  it("is for Installation Admins only, its Owner included", async () => {
    const w = await trial("Not yours");
    const owner = await w.person("admin");
    await expect(endTrial({ personId: owner }, w.id, "Not yours")).rejects.toThrow(Forbidden);
    expect((await row(w.id)).trial_closed_at).toBeNull();
  });

  it("refuses a wrong name, a session without a fresh second factor, and a Workspace that is no running trial", async () => {
    const w = await trial("Careful");
    await expect(endTrial(admin.actor, w.id, "Carefull")).rejects.toThrow(/name/);
    vi.stubEnv("ZIFFR_ADMIN_MFA", "required");
    await expect(endTrial({ personId: admin.actor.personId }, w.id, "Careful")).rejects.toThrow();
    vi.unstubAllEnvs();
    const over = await trial("Over", -1);
    await expect(endTrial(admin.actor, over.id, "Over")).rejects.toThrow(/still running/);
    const plain = await workspace("Plain"); cleanups.push(plain.cleanup);
    await expect(endTrial(admin.actor, plain.id, "Plain")).rejects.toThrow(/still running/);
    await expect(endTrial(admin.actor, "not-an-id", "x")).rejects.toThrow(Forbidden);
    await expect(endTrial(admin.actor, "d3e00000-0000-4000-8000-000000000001", "x")).rejects.toThrow(Forbidden);
    expect((await row(w.id)).trial_closed_at).toBeNull();
    expect(await lines(w.id)).toEqual([]);
  });

  it("closes the trial as its ordinary end does, and records it by id", async () => {
    const w = await trial("Ends today");
    const { deletedAt } = await endTrial(admin.actor, w.id, "Ends today");
    const after = await row(w.id);
    expect(new Date(after.trial_ends_at as string).getTime()).toBeLessThanOrEqual(Date.now());
    expect(after.trial_closed_at).not.toBeNull();
    expect(new Date(deletedAt!).getTime()).toBeGreaterThan(Date.now() + DAY / 2);
    expect(await lines(w.id)).toEqual([{ actor_id: admin.actor.personId, kind: "workspace.trial_ended", subject: w.id }]);
    await expect(endTrial(admin.actor, w.id, "Ends today")).rejects.toThrow(/still running/);
  });
});
