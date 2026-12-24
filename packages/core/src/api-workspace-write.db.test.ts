// Changing Workspace settings with an Access Key (GLOSSARY: Access Key, Workspace): each role's reach, all or nothing,
// the creator's role checked at use, and the Audit Log.
import { afterEach, describe, expect, it } from "vitest";
import { createAccessKey } from "./access-keys";
import { assertScope, Forbidden, type KeyActor } from "./actor";
import { workspaceSettings } from "./api-workspace";
import { changeWorkspaceSettingsWithKey } from "./api-workspace-write";
import { auditLog } from "./audit-log";
import { setRole } from "./invitations";
import { workspace } from "./test/db-fixtures";
import { workspaceName } from "./workspace-settings";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of cleanups.splice(0)) await c(); });
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

async function setup() {
  const w = await workspace(); cleanups.push(w.cleanup);
  const owner = await w.person("owner");
  const admin = await w.person("admin");
  /** A key of this person with the scope, as a call would resolve it with their role now. */
  const key = async (id: string, role: "owner" | "admin" | "member" | "guest"): Promise<KeyActor> => {
    const made = await createAccessKey(w.actor(id, role), { name: "Settings", scopes: ["workspace:write"], expiresOn: inDays(30) });
    return { ...w.actor(id, role), key: { id: String(made.id), name: "Settings", scopes: ["workspace:write"] } } as KeyActor;
  };
  return { w, owner, admin, key };
}

describe("changeWorkspaceSettingsWithKey", () => {
  it("lets an Owner change settings of both kinds, and writes them in the Audit Log", async () => {
    const { w, owner, key } = await setup();
    await changeWorkspaceSettingsWithKey(await key(owner, "owner"), {
      name: "Renamed", quick_add: false, quiet_hours: { from_hour: 19, to_hour: 8, days: [0, 6] }, default_retention: { keep_months: 24, then: "delete" },
      announcements: { add: [{ text: "Month end", level: "info", active: true, dismissible: true }] },
    });
    const now = await workspaceSettings(w.actor(owner, "owner"));
    expect(now).toMatchObject({ name: "Renamed", settings: { quick_add: false, quiet_hours: { from_hour: 19 } }, admin_settings: { default_retention: { keep_months: 24 }, announcements: [{ text: "Month end" }] } });
    expect((await auditLog(w.actor(owner, "owner"))).events.length).toBeGreaterThan(0);
  });

  it("changes nothing when an Admin sends a setting only an Owner may change", async () => {
    const { w, owner, admin, key } = await setup();
    const before = await workspaceName(w.actor(owner, "owner"));
    const actor = await key(admin, "admin");
    await expect(changeWorkspaceSettingsWithKey(actor, { name: "Renamed", default_retention: { keep_months: 24, then: "delete" } })).rejects.toBeInstanceOf(Forbidden);
    expect(await workspaceName(w.actor(owner, "owner"))).toBe(before);
    await changeWorkspaceSettingsWithKey(actor, { name: "By the Admin" });
    expect(await workspaceName(w.actor(owner, "owner"))).toBe("By the Admin");
  });

  it("changes nothing when one value is refused, and asks for at least one", async () => {
    const { w, owner, key } = await setup();
    const before = await workspaceName(w.actor(owner, "owner"));
    const actor = await key(owner, "owner");
    await expect(changeWorkspaceSettingsWithKey(actor, { name: "Renamed", time_zone: "Not/AZone" })).rejects.toThrow();
    await expect(changeWorkspaceSettingsWithKey(actor, {})).rejects.toThrow("at least one setting");
    expect(await workspaceName(w.actor(owner, "owner"))).toBe(before);
  });

  it("writes no Announcement when the call would pass the limit or names one twice", async () => {
    const { w, owner, key } = await setup();
    const actor = await key(owner, "owner");
    const one = { text: "Month end", active: true };
    await changeWorkspaceSettingsWithKey(actor, { announcements: { add: Array(9).fill(one) } });
    const rows = async () => (await workspaceSettings(w.actor(owner, "owner"))).admin_settings!.announcements;
    const [first] = await rows();
    await expect(changeWorkspaceSettingsWithKey(actor, { announcements: { add: [one, one] } })).rejects.toThrow("At most 10");
    await expect(changeWorkspaceSettingsWithKey(actor, { announcements: { remove: [first.id, first.id] } })).rejects.toThrow("only once");
    expect(await rows()).toHaveLength(9);
  });

  it("writes nothing when the Announcements would not fit, or one is named twice", async () => {
    const { w, owner, key } = await setup();
    const actor = await key(owner, "owner");
    const note = (text: string) => ({ text, active: true });
    await changeWorkspaceSettingsWithKey(actor, { announcements: { add: Array.from({ length: 10 }, (_, i) => note(`Note ${i}`)) } });
    const list = async () => (await workspaceSettings(w.actor(owner, "owner"))).admin_settings!.announcements as { id: string }[];
    const [first, second] = await list();
    await expect(changeWorkspaceSettingsWithKey(actor, { announcements: { remove: [first!.id], add: [note("A"), note("B")] } })).rejects.toThrow("At most 10");
    await expect(changeWorkspaceSettingsWithKey(actor, { announcements: { remove: [second!.id, second!.id] } })).rejects.toThrow("only once");
    expect(await list()).toHaveLength(10);
    await changeWorkspaceSettingsWithKey(actor, { announcements: { change: [{ id: first!.id, text: "Off now", active: false }], add: [note("A")] } });
    expect(await list()).toHaveLength(11);
  });

  it("gives Members and Guests no such key, and takes it from a demoted creator", async () => {
    const { w, owner, admin, key } = await setup();
    for (const role of ["member", "guest"] as const) await expect(key(await w.person(role), role)).rejects.toThrow();
    const was = await key(admin, "admin");
    await setRole(w.actor(owner, "owner"), admin, "member");
    await expect(changeWorkspaceSettingsWithKey({ ...was, role: "member" }, { quick_add: false })).rejects.toBeInstanceOf(Forbidden);
  });

  it("is not part of any other scope", async () => {
    const { w, owner } = await setup();
    const reader = { ...w.actor(owner, "owner"), key: { id: "1", name: "Read", scopes: ["metrics:read", "metrics:edit"] } } as KeyActor;
    await expect(changeWorkspaceSettingsWithKey(reader, { quick_add: false })).rejects.toThrow();
    expect(() => assertScope(reader, "workspace:write")).toThrow();
  });
});
