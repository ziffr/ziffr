// The consultant command against the real database (GLOSSARY: Installation, Access Key).
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { actorForKey, createAccessKey } from "./access-keys";
import { type Actor, Refused } from "./actor";
import { setUpAutomation } from "./automation-setup";
import { addConsultant, addConsultantWorkspace, consultantWorkspaces, removeConsultant } from "./consultant-setup";
import { parseArgs } from "./consultant-setup-cli";
import { db } from "./db";
import { setExportDestination } from "./export-destinations";
import { inviteByEmail, acceptInvitation } from "./invitations";
import { createScheduledExport } from "./scheduled-exports";
import { workspace } from "./test/db-fixtures";
import { createWebhook, replaceWebhookSecret } from "./webhooks";
import { personByAddress } from "./person-by-address";
import { createWorkspace } from "./page-data";

const made: string[] = [];
const addresses: string[] = [];
const ids: string[] = [];
// The command gives its people a sign-in. One left behind counts as a person using the Installation, so a later test file's
// only Installation Admin could no longer delete their account.
afterEach(async () => {
  for (const id of made.splice(0)) await db().from("workspaces").delete().eq("id", id);
  const { data } = await db().from("profiles").select("id, auth_user_id").or(`email.in.(${addresses.splice(0).join(",") || "none"}),id.in.(${ids.splice(0).join(",") || "none"})`).throwOnError();
  for (const p of data ?? []) {
    await db().from("profiles").delete().eq("id", p.id).throwOnError();
    if (p.auth_user_id) await db().auth.admin.deleteUser(p.auth_user_id as string);
  }
});

// The read-only key: a key of its own that may look and nothing else. The secret stays out of the assertions.
const readOnly = async (w: { id: string; readKey: { secret: string; expiresOn: string }; key: { expiresOn: string } }) => {
  const actor = (await actorForKey(w.readKey.secret))!;
  expect(actor.workspaceId).toBe(w.id);
  expect([...actor.key!.scopes].sort()).toEqual(["actions:read", "dashboards:read", "decks:read", "metrics:read"]);
  expect(w.readKey.expiresOn).toBe(w.key.expiresOn);
};

// The key of the only Workspace set up.
const only = (added: { workspaces: { key: { secret: string; expiresOn: string; scopes: string[] } }[] }) => {
  expect(added.workspaces).toHaveLength(1);
  return added.workspaces[0].key;
};

const address = (p: string) => {
  const made = `${p}-${randomUUID().slice(0, 8)}@example.com`;
  addresses.push(made);
  return made;
};

describe("consultant set-up", () => {
  it("makes a person with a key of their own, replaces it on a second run and takes everything back", async () => {
    const admin = address("owner");
    const email = address("consultant");
    const owner = await setUpAutomation({ admin, name: "n8n" }, {});
    made.push(owner.workspaceId);

    const first = await addConsultant({ admin, email });
    expect(first.role).toBe("admin");
    expect(await actorForKey(only(first).secret)).toMatchObject({ workspaceId: owner.workspaceId, role: "admin" });
    expect(only(first).scopes).toContain("feeds:write");
    await readOnly(first.workspaces[0]);

    const again = await addConsultant({ admin, email, role: "member" });
    expect(await actorForKey(only(first).secret)).toBeNull();
    expect(await actorForKey(first.workspaces[0].readKey.secret)).toBeNull();
    await readOnly(again.workspaces[0]);
    const theirs = (await actorForKey(only(again).secret))!;
    expect(theirs.role).toBe("member");
    expect(only(again).scopes).not.toContain("feeds:write");

    // A key they made themselves ends too.
    const own = await createAccessKey({ personId: theirs.personId, workspaceId: theirs.workspaceId, role: theirs.role }, { name: "Mine", scopes: ["metrics:read"], expiresOn: only(again).expiresOn });

    const gone = await removeConsultant({ admin, email });
    expect(gone.left).toEqual([]);
    expect(await actorForKey(only(again).secret)).toBeNull();
    expect(await actorForKey(own.secret)).toBeNull();
    expect(await actorForKey(again.workspaces[0].readKey.secret)).toBeNull();
    const { data } = await db().from("memberships").select("user_id").eq("workspace_id", owner.workspaceId).eq("user_id", theirs.personId);
    expect(data).toEqual([]);
    expect(await removeConsultant({ admin, email })).toEqual({ workspaces: [], left: [], failed: [] });
  });

  it("ends their Webhooks, names who they let in, and leaves a Workspace they own", async () => {
    const admin = address("owner");
    const email = address("consultant");
    const owner = await setUpAutomation({ admin, name: "n8n" }, {});
    made.push(owner.workspaceId);
    await expect(addConsultant({ admin, email, workspaceNames: ["No such Workspace"] })).rejects.toThrow("no Workspace with that name");
    const added = await addConsultant({ admin, email, workspaceNames: [owner.workspaceId] });
    const them = (await actorForKey(only(added).secret))!;
    const actor = { personId: them.personId, workspaceId: them.workspaceId, role: them.role };
    const hook = await createWebhook(actor, { name: "Theirs", url: "https://example.com/hook" });
    const friend = address("friend");
    const { token } = await inviteByEmail(actor, { email: friend, role: "member" }, undefined, false);
    const friendId = await personByAddress(friend, true);
    await acceptInvitation({ personId: friendId, verifiedEmail: friend }, token);

    // A Workspace of their own, made later, is none of the customer's business.
    const ownId = await createWorkspace(them.personId, "Their own");
    made.push(ownId);
    const own = await createAccessKey({ personId: them.personId, workspaceId: ownId, role: "owner" }, { name: "Own", scopes: ["metrics:read"], expiresOn: only(added).expiresOn });

    // The friend lets in another, leaves an invitation open, and is gone again before the consultant is removed.
    await db().from("memberships").update({ role: "admin" }).eq("workspace_id", owner.workspaceId).eq("user_id", friendId);
    const asFriend = { personId: friendId, workspaceId: owner.workspaceId, role: "admin" as const };
    const third = address("third");
    const invite = await inviteByEmail(asFriend, { email: third, role: "member" }, undefined, false);
    await acceptInvitation({ personId: await personByAddress(third, true), verifiedEmail: third }, invite.token);
    const waiting = address("waiting");
    await inviteByEmail(asFriend, { email: waiting, role: "member" }, undefined, false);
    await createWebhook(asFriend, { name: "Friends", url: "https://example.com/friend" });
    await db().from("memberships").delete().eq("workspace_id", owner.workspaceId).eq("user_id", friendId);

    const gone = await removeConsultant({ admin, email });
    expect(gone.workspaces.map((w) => w.webhooks)).toEqual([["Theirs"]]);
    expect(gone.left).toHaveLength(4);
    expect(gone.left.join("\n")).toContain("Their own: they are the Owner of this Workspace");
    expect(gone.left.join("\n")).toContain(third);
    expect(gone.left.join("\n")).toContain(waiting);
    expect(gone.left.join("\n")).toContain('Webhook "Friends"');
    const { data } = await db().from("webhooks").select("disabled_at").eq("id", hook.id).single();
    expect(data!.disabled_at).not.toBeNull();
    expect(await actorForKey(only(added).secret)).toBeNull();
    expect(await actorForKey(own.secret)).not.toBeNull();

    // Once the customer manages that Workspace too, it is named and left as it is.
    const { data: me } = await db().from("memberships").select("user_id").eq("workspace_id", owner.workspaceId).eq("role", "owner").single();
    await db().from("memberships").insert({ workspace_id: ownId, user_id: me!.user_id, role: "admin" });
    const again = await removeConsultant({ admin, email });
    expect(again.left.some((l) => l.includes("they are its Owner"))).toBe(true);
    expect(await actorForKey(own.secret)).not.toBeNull();
  });

  it("keeps neither key where a trial has room for only one of them", async () => {
    const admin = address("owner");
    const email = address("consultant");
    const owner = await setUpAutomation({ admin, name: "n8n" }, {});
    made.push(owner.workspaceId);
    await addConsultant({ admin, email });
    // A key of the customer's takes one of the two a trial allows.
    const { data: me } = await db().from("memberships").select("user_id").eq("workspace_id", owner.workspaceId).eq("role", "owner").single();
    await createAccessKey({ personId: me!.user_id as string, workspaceId: owner.workspaceId, role: "owner" }, { name: "Theirs", scopes: ["metrics:read"], expiresOn: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10) });
    await db().from("workspaces").update({ trial_ends_at: new Date(Date.now() + 7 * 86_400_000).toISOString() }).eq("id", owner.workspaceId).throwOnError();

    await expect(addConsultant({ admin, email })).rejects.toThrow(/none was kept there.*at most 2 Access Keys/);
    const them = await personByAddress(email, false);
    const { data } = await db().from("access_keys").select("id").eq("workspace_id", owner.workspaceId).eq("created_by", them).is("revoked_at", null).throwOnError();
    expect(data).toEqual([]);
  });

  it("sets up every Workspace the customer owns, makes further ones, and ends all of them", async () => {
    const admin = address("owner");
    const email = address("consultant");
    const owner = await setUpAutomation({ admin, name: "n8n" }, {});
    made.push(owner.workspaceId);
    const { data: me } = await db().from("memberships").select("user_id").eq("workspace_id", owner.workspaceId).eq("role", "owner").single();
    const second = await createWorkspace(me!.user_id as string, "Second");
    made.push(second);
    expect((await consultantWorkspaces(admin)).workspaces).toHaveLength(2);
    await expect(addConsultantWorkspace({ admin, email, name: "Early" })).rejects.toThrow("No person");

    const one = await addConsultant({ admin, email, workspaceNames: ["Second"] });
    expect(one.workspaces.map((w) => w.id)).toEqual([second]);
    // A Workspace of the customer's that they were not put into cannot be had by asking for its name.
    const firstName = (await consultantWorkspaces(admin)).workspaces.find((w) => w.id === owner.workspaceId)!.name;
    await expect(addConsultantWorkspace({ admin, email, name: firstName })).rejects.toThrow("they are not in it");

    const all = await addConsultant({ admin, email });
    expect(all.workspaces.map((w) => w.id).sort()).toEqual([owner.workspaceId, second].sort());
    for (const w of all.workspaces) expect(await actorForKey(w.key.secret)).toMatchObject({ workspaceId: w.id, role: "admin" });

    const service = await addConsultantWorkspace({ admin, email, name: "Service" });
    made.push(service.workspaces[0].id);
    await readOnly(service.workspaces[0]);
    expect(service.person).toBe(all.person);
    expect(await actorForKey(only(service).secret)).toMatchObject({ workspaceId: service.workspaces[0].id, role: "admin" });
    const { data: members } = await db().from("memberships").select("user_id, role").eq("workspace_id", service.workspaces[0].id);
    expect(members).toContainEqual({ user_id: me!.user_id, role: "owner" });
    const again = await addConsultantWorkspace({ admin, email, name: "Service" });
    expect(again.workspaces[0].id).toBe(service.workspaces[0].id);
    expect(await actorForKey(only(service).secret)).toBeNull();

    const them = await personByAddress(email, false);
    const { data: ws } = await db().from("workspaces").select("organisation_id").eq("id", owner.workspaceId).single();
    await db().from("organisation_admins").insert({ organisation_id: ws!.organisation_id, person_id: them });
    const gone = await removeConsultant({ admin, email });
    expect(gone.workspaces).toHaveLength(3);
    expect(gone.left).toEqual([expect.stringContaining("Organisation Admin")]);
    await db().from("organisation_admins").delete().eq("person_id", them);
    for (const w of [...all.workspaces, ...again.workspaces]) {
      expect(await actorForKey(w.key.secret)).toBeNull();
      expect(await actorForKey(w.readKey.secret)).toBeNull();
    }
    await expect(addConsultantWorkspace({ admin, email, name: "Later" })).rejects.toThrow("not a consultant");
  });

  it("makes a further Workspace only for those it set up, and never changes their role", async () => {
    const admin = address("owner");
    const email = address("consultant");
    const owner = await setUpAutomation({ admin, name: "n8n" }, {});
    made.push(owner.workspaceId);
    const name = (await consultantWorkspaces(admin)).workspaces[0].name;
    const role = async (personId: string) => (await db().from("memberships").select("role").eq("workspace_id", owner.workspaceId).eq("user_id", personId).single()).data!.role;

    const added = await addConsultant({ admin, email, role: "member" });
    const them = (await actorForKey(only(added).secret))!.personId;
    expect((await addConsultantWorkspace({ admin, email, name })).role).toBe("member");
    expect(await role(them)).toBe("member");

    await db().from("memberships").update({ role: "guest" }).eq("workspace_id", owner.workspaceId).eq("user_id", them).throwOnError();
    await expect(addConsultantWorkspace({ admin, email, name })).rejects.toThrow("not a consultant");
    await expect(addConsultantWorkspace({ admin, email, name: "Another" })).rejects.toThrow("not a consultant");
    expect(await role(them)).toBe("guest");

    // Someone who is in the Workspace without ever having been set up.
    const colleague = address("colleague");
    const colleagueId = await personByAddress(colleague, true);
    await db().from("memberships").insert({ workspace_id: owner.workspaceId, user_id: colleagueId, role: "member" }).throwOnError();
    await expect(addConsultantWorkspace({ admin, email: colleague, name: "Mine" })).rejects.toThrow("not a consultant");
    expect(await role(colleagueId)).toBe("member");
  });

  it("names a connection and a destination that nobody can be traced for", async () => {
    vi.stubEnv("ZIFFR_SMTP_URL", "smtp://127.0.0.1:1");
    vi.stubEnv("ZIFFR_MAIL_FROM", "Ziffr <ziffr@example.test>");
    vi.stubEnv("ZIFFR_SITE_URL", "https://ziffr.example.test");
    const w = await workspace();
    try {
      const admin = address("owner");
      const email = address("consultant");
      const ownerId = await w.person("owner", { email: admin });
      const metric = await w.metric(ownerId, { name: "Orders", unit: "EUR" });
      const { data: everyone } = await db().from("groups").select("id").eq("workspace_id", w.id).eq("everyone", true).single();
      await db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: metric.id, group_id: everyone!.id, role: "viewer" }).throwOnError();
      await addConsultant({ admin, email });
      const them = await personByAddress(email, false);
      const { id } = await createScheduledExport(w.actor(ownerId), { name: "Old", metricIds: [metric.id], schedule: { kind: "daily", hour: 6, minute: 0 }, timeZone: "UTC", format: "csv" });
      await db().from("export_destinations").insert({ export_id: id, workspace_id: w.id, endpoint: "https://localhost:9", region: "auto", bucket: "numbers", prefix: "", access_key_id: "x", secret_key: "x" }).throwOnError();
      const teams = { workspace_id: w.id, tenant_id: randomUUID(), connected_by: null as string | null };
      await db().from("teams_connections").insert(teams).throwOnError();

      let left = (await removeConsultant({ admin, email })).left.join("\n");
      expect(left).toContain('Scheduled Export "Old" sends is not known');
      expect(left).toContain("who connected Teams is not known");

      // Traced to them by the row alone, with nothing in the Audit Log.
      await addConsultant({ admin, email });
      await db().from("teams_connections").update({ connected_by: them }).eq("workspace_id", w.id).throwOnError();
      left = (await removeConsultant({ admin, email })).left.join("\n");
      expect(left).toContain("Teams was connected by them");
    } finally {
      vi.unstubAllEnvs();
      await w.cleanup();
    }
  });

  it("names a destination that was changed after the last time somebody set it", async () => {
    vi.stubEnv("ZIFFR_EXPORT_PRIVATE_HOSTS", "localhost");
    vi.stubEnv("ZIFFR_SMTP_URL", "smtp://127.0.0.1:1");
    vi.stubEnv("ZIFFR_MAIL_FROM", "Ziffr <ziffr@example.test>");
    vi.stubEnv("ZIFFR_SITE_URL", "https://ziffr.example.test");
    const w = await workspace();
    try {
      const admin = address("owner");
      const email = address("consultant");
      const ownerId = await w.person("owner", { email: admin });
      const metric = await w.metric(ownerId, { name: "Orders", unit: "EUR" });
      const { data: everyone } = await db().from("groups").select("id").eq("workspace_id", w.id).eq("everyone", true).single();
      await db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: metric.id, group_id: everyone!.id, role: "viewer" }).throwOnError();
      await addConsultant({ admin, email });
      const { id } = await createScheduledExport(w.actor(ownerId), { name: "Moved", metricIds: [metric.id], schedule: { kind: "daily", hour: 6, minute: 0 }, timeZone: "UTC", format: "csv" });
      await setExportDestination(w.actor(ownerId), id, { endpoint: "https://localhost:9", bucket: "numbers", prefix: "", accessKeyId: "AKIATESTNEVERSHOWN01", secretKey: "s3cr3t/Never+Shown0123456789" });
      expect((await removeConsultant({ admin, email })).left.join("\n")).not.toContain('Scheduled Export "Moved"');

      await addConsultant({ admin, email });
      await db().from("export_destinations").update({ updated_at: new Date(Date.now() + 3_600_000).toISOString() }).eq("workspace_id", w.id).eq("export_id", id).throwOnError();
      expect((await removeConsultant({ admin, email })).left.join("\n")).toContain('Scheduled Export "Moved" sends is not known');
    } finally {
      vi.unstubAllEnvs();
      await w.cleanup();
    }
  });

  it("stops where their Scheduled Exports send, and names what else they set up", async () => {
    vi.stubEnv("ZIFFR_EXPORT_PRIVATE_HOSTS", "localhost");
    vi.stubEnv("ZIFFR_SMTP_URL", "smtp://127.0.0.1:1");
    vi.stubEnv("ZIFFR_MAIL_FROM", "Ziffr <ziffr@example.test>");
    vi.stubEnv("ZIFFR_SITE_URL", "https://ziffr.example.test");
    const w = await workspace();
    try {
      const admin = address("owner");
      const email = address("consultant");
      const ownerId = await w.person("owner", { email: admin });
      const metric = await w.metric(ownerId, { name: "Orders", unit: "EUR" });
      const { data: everyone } = await db().from("groups").select("id").eq("workspace_id", w.id).eq("everyone", true).single();
      await db().from("shares").insert({ workspace_id: w.id, object_type: "metric", object_id: metric.id, group_id: everyone!.id, role: "viewer" });
      await addConsultant({ admin, email });
      const them = { personId: await personByAddress(email, false), workspaceId: w.id, role: "admin" as const };
      const friend = address("friend");
      const { token } = await inviteByEmail(them, { email: friend, role: "admin" }, undefined, false);
      const friendId = await personByAddress(friend, true);
      await acceptInvitation({ personId: friendId, verifiedEmail: friend }, token);
      const asFriend = { personId: friendId, workspaceId: w.id, role: "admin" as const };

      const to = { endpoint: "https://localhost:9", bucket: "numbers", prefix: "", accessKeyId: "AKIATESTNEVERSHOWN01", secretKey: "s3cr3t/Never+Shown0123456789" };
      const make = async (name: string, by: Actor) => {
        const { id } = await createScheduledExport(by, { name, metricIds: [metric.id], schedule: { kind: "daily", hour: 6, minute: 0 }, timeZone: "UTC", format: "csv" });
        await setExportDestination(by, id, to);
        return id;
      };
      const own = await make("Theirs", them);
      const redirected = await make("Customers", w.actor(ownerId));
      await setExportDestination(them, redirected, to);
      const kept = await make("Untouched", w.actor(ownerId));
      await make("Friends", asFriend);
      const hook = await createWebhook(w.actor(ownerId), { name: "Rekeyed", url: "https://example.com/hook" });
      await replaceWebhookSecret(asFriend, hook.id);
      await db().from("contacts").insert({ workspace_id: w.id, person_id: friendId, email: friend, created_by: them.personId }).throwOnError();

      const gone = await removeConsultant({ admin, email });
      expect(gone.workspaces[0].exports.sort()).toEqual(["Customers", "Theirs"]);
      const { data } = await db().from("export_destinations").select("export_id").eq("workspace_id", w.id);
      expect(data!.map((d) => d.export_id)).not.toContain(own);
      expect(data!.map((d) => d.export_id)).toContain(kept);
      const left = gone.left.join("\n");
      expect(left).toContain('Scheduled Export "Friends"');
      expect(left).toContain('Webhook "Rekeyed"');
      expect(left).toContain("1 Contact(s) added by them");
    } finally {
      vi.unstubAllEnvs();
      await w.cleanup();
    }
  });

  it("never takes the customer's own account, and needs add or remove", async () => {
    const admin = address("owner");
    const owner = await setUpAutomation({ admin, name: "n8n" }, {});
    made.push(owner.workspaceId);
    await expect(addConsultant({ admin, email: admin })).rejects.toThrow("customer's own account");
    expect(() => parseArgs(["--admin", admin])).toThrow("add, workspace, remove");
  });

  it("checks a person by their id after the address is gone, and does not call an unknown address done", async () => {
    const admin = address("owner");
    const email = address("consultant");
    const owner = await setUpAutomation({ admin, name: "n8n" }, {});
    made.push(owner.workspaceId);
    const added = await addConsultant({ admin, email });
    // As after a deleted account: the row stays, without the address.
    ids.push(added.person!);
    await db().from("profiles").update({ email: null }).eq("id", added.person!);

    const blind = await removeConsultant({ admin, email });
    expect(blind.noPerson).toBe(true);
    expect(blind.left.join("\n")).toContain("No person has that address");
    expect(await actorForKey(only(added).secret)).not.toBeNull();

    const gone = await removeConsultant({ admin, email, person: added.person });
    expect(gone.left).toEqual([]);
    expect(await actorForKey(only(added).secret)).toBeNull();
    await expect(removeConsultant({ admin, email, person: "x) or (1" })).rejects.toThrow("not a person's id");
    // Its ended key is still a sign of them, so a second run says nothing.
    expect((await removeConsultant({ admin, email, person: added.person })).left).toEqual([]);

    const nobody = await removeConsultant({ admin, email, person: randomUUID() });
    expect(nobody.left.join("\n")).toContain("No person has the id");
    expect(nobody.failed).toHaveLength(1);

    const stranger = await personByAddress(address("stranger"), true);
    const wrong = await removeConsultant({ admin, email, person: stranger });
    expect(wrong.left).toEqual([expect.stringContaining("no sign of having been set up")]);
    expect(wrong.failed).toEqual([]);
  });

  it("does not take a failed look-up for an unknown address", async () => {
    const client = db();
    const failing: Record<string, unknown> = { then: (done: (v: unknown) => unknown, fail: (e: unknown) => unknown) => Promise.resolve({ data: null, error: { message: "down" } }).then(done, fail) };
    for (const step of ["select", "eq", "is", "limit"]) failing[step] = () => failing;
    const spy = vi.spyOn(client, "from").mockReturnValue(failing as never);
    try {
      const error = await personByAddress(address("someone"), true).catch((e) => e);
      expect(error).not.toBeInstanceOf(Refused);
      expect(error.message).toContain("could not be looked up");
    } finally {
      spy.mockRestore();
    }
  });

  it("sets nothing up for someone blocked in the Organisation, and still locks them out", async () => {
    const admin = address("owner");
    const email = address("consultant");
    const owner = await setUpAutomation({ admin, name: "n8n" }, {});
    made.push(owner.workspaceId);
    const added = await addConsultant({ admin, email });
    const personId = added.person!;
    const { data: ws } = await db().from("workspaces").select("organisation_id").eq("id", owner.workspaceId).single().throwOnError();
    const { data: me } = await db().from("memberships").select("user_id").eq("workspace_id", owner.workspaceId).eq("role", "owner").single().throwOnError();
    const block = async (id: string) => { await db().from("organisation_blocks").insert({ organisation_id: ws.organisation_id, person_id: id, blocked_by: me.user_id }).throwOnError(); };
    const unblock = async () => { await db().from("organisation_blocks").delete().eq("organisation_id", ws.organisation_id).throwOnError(); };
    try {
      await block(personId);
      await expect(addConsultant({ admin, email, role: "member" })).rejects.toThrow("that person is blocked there");
      await expect(addConsultantWorkspace({ admin, email, name: "Second" })).rejects.toThrow("that person is blocked there");
      // Nothing was changed: the two keys made before the block are still the only ones and no Workspace was added.
      const { data: keys } = await db().from("access_keys").select("id").eq("workspace_id", owner.workspaceId).eq("created_by", personId).is("revoked_at", null).throwOnError();
      expect(keys).toHaveLength(2);
      expect((await consultantWorkspaces(admin)).workspaces).toHaveLength(1);
      await unblock();

      await block(me.user_id as string);
      // A Workspace the customer's account is blocked in is not one it manages.
      await expect(addConsultant({ admin, email })).rejects.toThrow("not an Owner or Admin");
      await unblock();

      await block(personId);
      const gone = await removeConsultant({ admin, email });
      expect(gone.failed).toEqual([]);
      expect(await actorForKey(only(added).secret)).toBeNull();
      const { data: left } = await db().from("memberships").select("user_id").eq("workspace_id", owner.workspaceId).eq("user_id", personId).throwOnError();
      expect(left).toEqual([]);
    } finally {
      await unblock();
    }
  });
});
