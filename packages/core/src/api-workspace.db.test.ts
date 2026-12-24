// What the settings read for programs tells each role (GLOSSARY: Workspace): never more than the settings screens do.
import { afterEach, describe, expect, it } from "vitest";
import { workspaceSettings } from "./api-workspace";
import { db } from "./db";
import { workspace } from "./test/db-fixtures";
import { createWorkspaceAnnouncement } from "./workspace-announcements";
import { workspaceName } from "./workspace-settings";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });

describe("workspaceSettings", () => {
  it("answers each role's key with what that person sees in the settings, and no more", async () => {
    const w = await workspace(); cleanups.push(w.cleanup);
    const ada = await w.person("owner");
    await givenSettings(w.id);
    await createWorkspaceAnnouncement(w.actor(ada, "owner"), { text: "Month end on Friday", level: "info", active: true, dismissible: true });
    for (const role of ["owner", "admin", "member", "guest"] as const) {
      const who = role === "owner" ? ada : await w.person(role);
      const body = await workspaceSettings(w.actor(who, role));
      expect(body).toMatchObject({ id: w.id, name: await workspaceName(w.actor(who, role)), app_look: null });
      expect(body.settings === null).toBe(role === "guest");
      expect(body.admin_settings === null).toBe(role !== "owner" && role !== "admin");
      expect(body.owner_settings === null).toBe(role !== "owner");
      if (body.settings) {
        expect(body.settings.quiet_hours).toEqual({ from_hour: 20, to_hour: 7, days: [0, 6], time_zone: null });
        expect(body.settings.profile.country).toBe("DE");
        expect(body.settings.personal_webhooks_allowed).toBe(false);
      }
      if (body.admin_settings) {
        expect(body.admin_settings.announcements).toMatchObject([{ text: "Month end on Friday", state: "running" }]);
        expect(body.admin_settings.limits.length).toBeGreaterThan(0);
        expect(body.admin_settings).toMatchObject({ default_retention: null, ask_ziffr: null, accepts_offers: false, deletion_scheduled_at: null });
      }
      if (body.owner_settings) expect(body.owner_settings).toMatchObject({ join_domain: null, encrypted: expect.any(Boolean) });
      // No person is named: not the author of the Announcement, not anyone's address.
      expect(JSON.stringify(body)).not.toMatch(/@|ByName|created_by/);
    }
  });
});

/** A Workspace Profile with a country, and default quiet hours. */
async function givenSettings(workspaceId: string): Promise<void> {
  const a = await db().from("workspaces").update({ country: "DE" }).eq("id", workspaceId);
  const b = await db().rpc("set_quiet_hours", { p_workspace: workspaceId, p_person: null, p_from: 20, p_to: 7, p_days: [6, 0], p_zone: null, p_clear: false });
  if (a.error || b.error) throw new Error(a.error?.message ?? b.error?.message);
}
