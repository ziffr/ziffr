// The consultant command against the real database (GLOSSARY: Installation, Access Key).
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { actorForKey, createAccessKey } from "./access-keys";
import { setUpAutomation } from "./automation-setup";
import { addConsultant, removeConsultant } from "./consultant-setup";
import { parseArgs } from "./consultant-setup-cli";
import { db } from "./db";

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

  it("never takes the customer's own account, and needs add or remove", async () => {
    const admin = address("owner");
    const owner = await setUpAutomation({ admin, name: "n8n" }, {});
    made.push(owner.workspaceId);
    await expect(addConsultant({ admin, email: admin })).rejects.toThrow("customer's own account");
    expect(() => parseArgs(["--admin", admin])).toThrow("add or remove");
  });
});
