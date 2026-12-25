// The consultant command against the real database (GLOSSARY: Installation, Access Key).
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { actorForKey, createAccessKey } from "./access-keys";
import type { Actor } from "./actor";
import { setUpAutomation } from "./automation-setup";
import { addConsultant, consultantWorkspaces, removeConsultant } from "./consultant-setup";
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
afterEach(async () => {
  for (const id of made.splice(0)) await db().from("workspaces").delete().eq("id", id);
});

const address = (p: string) => `${p}-${randomUUID().slice(0, 8)}@example.com`;

describe("consultant set-up", () => {
  it("makes a person with a key of their own, replaces it on a second run and takes everything back", async () => {
    const admin = address("owner");
    const email = address("consultant");
    const owner = await setUpAutomation({ admin, name: "n8n" }, {});
    made.push(owner.workspaceId);

    const first = await addConsultant({ admin, email });
    expect(first.role).toBe("admin");
    expect(await actorForKey(first.key.secret)).toMatchObject({ workspaceId: owner.workspaceId, role: "admin" });
    expect(first.key.scopes).toContain("feeds:write");

    const again = await addConsultant({ admin, email, role: "member" });
    expect(await actorForKey(first.key.secret)).toBeNull();
    const theirs = (await actorForKey(again.key.secret))!;
    expect(theirs.role).toBe("member");
    expect(again.key.scopes).not.toContain("feeds:write");

    // A key they made themselves ends too.
    const own = await createAccessKey({ personId: theirs.personId, workspaceId: theirs.workspaceId, role: theirs.role }, { name: "Mine", scopes: ["metrics:read"], expiresOn: again.key.expiresOn });

    const gone = await removeConsultant({ admin, email });
    expect(gone.left).toEqual([]);
    expect(await actorForKey(again.key.secret)).toBeNull();
    expect(await actorForKey(own.secret)).toBeNull();
    const { data } = await db().from("memberships").select("user_id").eq("workspace_id", owner.workspaceId).eq("user_id", theirs.personId);
    expect(data).toEqual([]);
    expect(await removeConsultant({ admin, email })).toEqual({ workspaces: [], left: [] });
  });

  it("ends their Webhooks, names who they let in, and leaves a Workspace they own", async () => {
    const admin = address("owner");
    const email = address("consultant");
    const owner = await setUpAutomation({ admin, name: "n8n" }, {});
    made.push(owner.workspaceId);
    await expect(addConsultant({ admin, email, workspaceName: "No such Workspace" })).rejects.toThrow("no Workspace with that name");
    const added = await addConsultant({ admin, email, workspaceName: owner.workspaceId });
    const them = (await actorForKey(added.key.secret))!;
    const actor = { personId: them.personId, workspaceId: them.workspaceId, role: them.role };
    const hook = await createWebhook(actor, { name: "Theirs", url: "https://example.com/hook" });
    const friend = address("friend");
    const { token } = await inviteByEmail(actor, { email: friend, role: "member" }, undefined, false);
    const friendId = await personByAddress(friend, true);
    await acceptInvitation({ personId: friendId, verifiedEmail: friend }, token);

    // A Workspace of their own, made later, is none of the customer's business.
    const ownId = await createWorkspace(them.personId, "Their own");
    made.push(ownId);
    const own = await createAccessKey({ personId: them.personId, workspaceId: ownId, role: "owner" }, { name: "Own", scopes: ["metrics:read"], expiresOn: added.key.expiresOn });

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
    expect(gone.left).toHaveLength(3);
    expect(gone.left.join("\n")).toContain(third);
    expect(gone.left.join("\n")).toContain(waiting);
    expect(gone.left.join("\n")).toContain('Webhook "Friends"');
    const { data } = await db().from("webhooks").select("disabled_at").eq("id", hook.id).single();
    expect(data!.disabled_at).not.toBeNull();
    expect(await actorForKey(added.key.secret)).toBeNull();
    expect(await actorForKey(own.secret)).not.toBeNull();

    // Once the customer manages that Workspace too, it is named and left as it is.
    const { data: me } = await db().from("memberships").select("user_id").eq("workspace_id", owner.workspaceId).eq("role", "owner").single();
    await db().from("memberships").insert({ workspace_id: ownId, user_id: me!.user_id, role: "admin" });
    const again = await removeConsultant({ admin, email });
    expect(again.left.some((l) => l.includes("they are its Owner"))).toBe(true);
    expect(await actorForKey(own.secret)).not.toBeNull();
  });

  it("asks which Workspace when there are several, and names a role that leaving does not end", async () => {
    const admin = address("owner");
    const email = address("consultant");
    const owner = await setUpAutomation({ admin, name: "n8n" }, {});
    made.push(owner.workspaceId);
    await addConsultant({ admin, email });
    const { data: me } = await db().from("memberships").select("user_id").eq("workspace_id", owner.workspaceId).eq("role", "owner").single();
    made.push(await createWorkspace(me!.user_id as string, "Second"));
    expect((await consultantWorkspaces(admin)).workspaces).toHaveLength(2);
    await expect(addConsultant({ admin, email })).rejects.toThrow("Say which");

    const them = await personByAddress(email, false);
    const { data: ws } = await db().from("workspaces").select("organisation_id").eq("id", owner.workspaceId).single();
    await db().from("organisation_admins").insert({ organisation_id: ws!.organisation_id, person_id: them });
    const gone = await removeConsultant({ admin, email });
    expect(gone.left).toEqual([expect.stringContaining("Organisation Admin")]);
    await db().from("organisation_admins").delete().eq("person_id", them);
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
    expect(() => parseArgs(["--admin", admin])).toThrow("add or remove");
  });
});
