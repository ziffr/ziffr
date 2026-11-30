// Who is offered a Pack (spec 0072; GLOSSARY: Pack, Workspace Role): exactly those `assertManages` lets add one.
import { describe, expect, it } from "vitest";
import type { Actor, WorkspaceRoleName } from "./actor";
import { mayAddPack } from "./packs";
import { DEMO_WORKSPACE_ID } from "./team";

const actor = (role: WorkspaceRoleName, more: object = {}) => ({ personId: "p", workspaceId: "00000000-0000-4000-8000-000000000000", role, ...more }) as Actor;

describe("mayAddPack", () => {
  it("is for Owners and Admins", () => {
    expect((["owner", "admin", "member", "guest"] as const).map((r) => mayAddPack(actor(r)))).toEqual([true, true, false, false]);
  });

  it("is never for the demo or for an Access Key", () => {
    expect(mayAddPack(actor("owner", { workspaceId: DEMO_WORKSPACE_ID }))).toBe(false);
    expect(mayAddPack(actor("owner", { key: {} }))).toBe(false);
  });
});
