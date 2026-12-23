// Acting after a yes against the database, with the switch on (spec 0134, ticket #3598; GLOSSARY: Assistants act after a
// yes): who may be given each permission, the Workspace setting and the check the later tools call.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("./after-a-yes-switch", () => ({ AFTER_A_YES_OFFERED: true }));

import { AFTER_YES_SCOPES, type Actor, type KeyActor, type Scope } from "./actor";
import { checkKeyRequest } from "./access-keys";
import { assertMayActAfterYes, assistantsActAfterYes } from "./after-a-yes";
import { requestedScopes } from "./assistant-connections";
import { db } from "./db";
import { setAssistantsActAfterYes, workspaceAssistantsActAfterYes } from "./workspace-settings";

const later = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
let owner: Actor, member: Actor;
const connection = (of: Actor, ...scopes: Scope[]): KeyActor => ({ ...of, key: { id: "k", scopes } });

beforeAll(async () => {
  const { data, error } = await db().from("workspaces").insert({ name: `after-a-yes ${Date.now()}` }).select("id").single();
  if (error || !data) throw new Error(error?.message);
  owner = { personId: "00000000-0000-0000-0000-000000000001", workspaceId: data.id, role: "owner" };
  member = { ...owner, role: "member" };
});

afterAll(async () => {
  // Left behind, the Workspace would stop the demo's guard tests from running.
  const { error } = await db().from("workspaces").delete().eq("id", owner.workspaceId);
  if (error) throw new Error(error.message);
});

describe("the permissions, offered", () => {
  it("are known to an assistant that asks", () => {
    expect(requestedScopes(AFTER_YES_SCOPES.join(" "))).toEqual(AFTER_YES_SCOPES);
  });

  it("go to an assistant only, never to a program's key and never from a key", () => {
    expect(checkKeyRequest(owner, ["figures:send", "addresses:new"], later, { assistant: true }).scopes).toHaveLength(2);
    expect(() => checkKeyRequest(owner, ["figures:send"], later)).toThrow("act after a yes");
    expect(() => checkKeyRequest(connection(owner, "figures:send") as unknown as Actor, ["figures:send"], later, { assistant: true })).toThrow("A key cannot make keys");
  });

  it("follow the role, and new addresses need something to send", () => {
    expect(() => checkKeyRequest(member, ["people:invite"], later, { assistant: true })).toThrow("cannot invite");
    expect(checkKeyRequest(member, ["shares:confirm"], later, { assistant: true }).scopes).toEqual(["shares:confirm"]);
    expect(() => checkKeyRequest(owner, ["addresses:new"], later, { assistant: true })).toThrow("needs Share after my yes");
  });
});

describe("the database", () => {
  it("lets only an assistant's key hold a permission for acting after a yes", async () => {
    const key = (kind: string) => ({ workspace_id: owner.workspaceId, created_by: owner.personId, name: "k", prefix: randomUUID().slice(0, 12), secret_hash: randomUUID(), scopes: ["figures:send"], expires_on: later, kind });
    const { error } = await db().from("access_keys").insert(key("program"));
    expect(error?.message).toContain("access_keys_after_a_yes_assistant_only");
  });
});

describe("the Workspace setting", () => {
  it("is off for a new Workspace, changed by Owners and Admins only, and audited", async () => {
    expect(await workspaceAssistantsActAfterYes(member)).toBe(false);
    await setAssistantsActAfterYes(owner, true);
    await expect(setAssistantsActAfterYes(member, false)).rejects.toThrow("Only Owners and Admins");
    await expect(setAssistantsActAfterYes(connection(owner) as unknown as Actor, false)).rejects.toThrow("Only Owners and Admins");
    await expect(setAssistantsActAfterYes(owner, "off")).rejects.toThrow("on or off");
    await setAssistantsActAfterYes(owner, false);
    expect(await assistantsActAfterYes(owner.workspaceId)).toBe(false);
    const { data } = await db().from("audit_events").select("kind").eq("workspace_id", owner.workspaceId);
    expect(data?.map((r) => r.kind)).toContain("workspace.assistants_act_after_yes_changed");
    await setAssistantsActAfterYes(owner, true);
  });
});

describe("assertMayActAfterYes", () => {
  it("lets a connection act with its permission and the setting on", async () => {
    await setAssistantsActAfterYes(owner, true);
    await expect(assertMayActAfterYes(connection(owner, "people:invite"), "people:invite")).resolves.toBeUndefined();
  });

  it("refuses without the permission, for another scope, for a person and after a change of role", async () => {
    await expect(assertMayActAfterYes(connection(owner, "figures:send"), "people:invite")).rejects.toThrow("lacks the scope");
    await expect(assertMayActAfterYes(connection(owner, "metrics:read"), "metrics:read")).rejects.toThrow("Forbidden");
    await expect(assertMayActAfterYes(owner as unknown as KeyActor, "people:invite")).rejects.toThrow("Forbidden");
    await expect(assertMayActAfterYes(connection(member, "people:invite"), "people:invite")).rejects.toThrow("role no longer allows");
  });

  it("refuses at once when the setting is switched off", async () => {
    await setAssistantsActAfterYes(owner, false);
    await expect(assertMayActAfterYes(connection(owner, "figures:send"), "figures:send")).rejects.toThrow("do not act after a yes");
    await setAssistantsActAfterYes(owner, true);
  });
});
