// Changing Workspace settings with an Access Key (GLOSSARY: Access Key, Workspace): each role's reach, all or nothing,
// the creator's role checked at use, and the Audit Log.
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { createAccessKey } from "./access-keys";
import { assertScope, Forbidden, Refused, type KeyActor } from "./actor";
import { workspaceSettings } from "./api-workspace";
import { appLookOffers } from "./app-look-choice";
import { changeWorkspaceSettingsWithKey, ConfirmSendingNeeded } from "./api-workspace-write";
import { auditLog } from "./audit-log";
import { db } from "./db";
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

  it("writes the App Look into the applied saved look, and null keeps the list", async () => {
    const { w, owner, key } = await setup();
    const actor = await key(owner, "owner");
    const looks = async () => (await appLookOffers(w.actor(owner, "owner"))).looks.map((l) => ({ applied: l.applied, look: l.look?.light }));
    await changeWorkspaceSettingsWithKey(actor, { app_look: { light: { "--color-primary": "#1d4ed8", "--color-primary-foreground": "#FFFFFF" }, dark: {} } });
    await changeWorkspaceSettingsWithKey(actor, { app_look: { light: { "--color-primary": "#1e40af", "--color-primary-foreground": "#FFFFFF" }, dark: {} } });
    expect(await looks()).toEqual([{ applied: true, look: expect.objectContaining({ "--color-primary": expect.stringMatching(/1e40af/i) }) }]);
    await changeWorkspaceSettingsWithKey(actor, { app_look: null });
    expect((await workspaceSettings(w.actor(owner, "owner"))).app_look).toBeNull();
    expect(await looks()).toEqual([{ applied: false, look: expect.objectContaining({ "--color-primary": expect.stringMatching(/1e40af/i) }) }]);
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

  it("lets an assistant's sign-in change only names, dates, numbers and looks", async () => {
    const { w, owner, key } = await setup();
    const actor = await key(owner, "owner");
    const client = "zc_" + "W".repeat(22);
    await db().from("oauth_clients").insert({ id: client, name: "Assistant", redirect_uris: ["http://127.0.0.1/cb"] }).throwOnError();
    cleanups.push(async () => { await db().from("access_keys").delete().eq("id", Number(actor.key.id)); await db().from("oauth_clients").delete().eq("id", client); });
    await db().from("access_keys").update({ kind: "assistant", oauth_client_id: client }).eq("id", Number(actor.key.id)).throwOnError();
    await changeWorkspaceSettingsWithKey(actor, { name: "Renamed", time_zone: "Europe/Berlin", profile: { currency: null } });
    for (const other of [{ quick_add: true }, { holds_what_goes_out: false }, { accepts_offers: false }, { testers: [] }, { domain_joining: true }, { spreadsheet_links_on: false }, { announcements: {} }, { limits: {} }, { stage: null }, { default_retention: null }]) {
      await expect(changeWorkspaceSettingsWithKey(actor, { name: "Not this", ...other })).rejects.toThrow("assistant's sign-in does not change");
    }
    expect(await workspaceName(w.actor(owner, "owner"))).toBe("Renamed");
  });

  it("ends Hold what goes out only with the token of a first call, for that key and that list", async () => {
    const { w, owner, key } = await setup();
    const actor = await key(owner, "owner");
    await db().from("workspaces").update({ hold_sending: true }).eq("id", w.id).throwOnError();
    const holds = async () => (await db().from("workspaces").select("hold_sending").eq("id", w.id).single().throwOnError()).data!.hold_sending;
    const refused = async (as: KeyActor, token?: string) => {
      const e = await changeWorkspaceSettingsWithKey(as, { name: "Renamed", holds_what_goes_out: false, confirm_token: token }).then(() => null, (x: unknown) => x);
      expect(e).toBeInstanceOf(ConfirmSendingNeeded);
      return e as ConfirmSendingNeeded;
    };
    const first = await refused(actor);
    expect(first).toBeInstanceOf(Refused);
    expect(first.wouldBeSent.join(" ")).toContain("New email and chat messages");
    await refused(actor, "true");
    await refused(actor, `${Date.now() - 1}.${first.token.split(".")[1]}`);
    await refused(await key(owner, "owner"), first.token);
    await w.person("member"); // the list changes
    const again = await refused(actor, first.token);
    expect(await holds()).toBe(true);
    await changeWorkspaceSettingsWithKey(actor, { name: "Renamed", holds_what_goes_out: false, confirm_token: again.token });
    expect(await holds()).toBe(false);
  });

  it("fits a confirm token to the same change and to one switch of the hold", async () => {
    const { w, owner, key } = await setup();
    const actor = await key(owner, "owner");
    const hold = (on: boolean) => db().from("workspaces").update({ hold_sending: on }).eq("id", w.id).throwOnError();
    const tokenFor = async (input: object) => ((await changeWorkspaceSettingsWithKey(actor, input).then(() => null, (x: unknown) => x)) as ConfirmSendingNeeded).token;
    await hold(true);
    const token = await tokenFor({ holds_what_goes_out: false });
    await expect(changeWorkspaceSettingsWithKey(actor, { name: "Added later", holds_what_goes_out: false, confirm_token: token })).rejects.toBeInstanceOf(ConfirmSendingNeeded);
    await changeWorkspaceSettingsWithKey(actor, { holds_what_goes_out: false, confirm_token: token });
    await hold(true);
    await expect(changeWorkspaceSettingsWithKey(actor, { holds_what_goes_out: false, confirm_token: token })).rejects.toBeInstanceOf(ConfirmSendingNeeded);
  });

  it("opens domain joining only for an address the app counts as proven", async () => {
    const { w, key } = await setup();
    const domain = `${randomUUID().slice(0, 8)}.example`;
    for (const provider of ["azure", "google"]) {
      const owner = await w.person("owner");
      const { data, error } = await db().auth.admin.createUser({ email: `${provider}@${domain}`, email_confirm: true, app_metadata: { provider } });
      expect(error).toBeNull();
      cleanups.push(async () => { await db().auth.admin.deleteUser(data.user!.id); });
      await db().from("profiles").update({ auth_user_id: data.user!.id }).eq("id", owner).throwOnError();
      const change = changeWorkspaceSettingsWithKey(await key(owner, "owner"), { domain_joining: true });
      if (provider === "azure") await expect(change).rejects.toThrow("needs to be verified");
      else await change;
      expect((await db().from("workspaces").select("join_domain").eq("id", w.id).single().throwOnError()).data!.join_domain).toBe(provider === "azure" ? null : domain);
    }
  });
});
