// The Access Keys page's groups of scopes (GLOSSARY: Access Key).
import { describe, expect, it } from "vitest";
import { AFTER_YES_SCOPES, CREATING_SCOPES, SCOPES } from "@ziffr/core/actor";
import { offeredScopeGroups } from "./scope-groups";

const listed = (o: Parameters<typeof offeredScopeGroups>[0]) => offeredScopeGroups(o).flatMap((g) => g.scopes);

describe("offeredScopeGroups", () => {
  it("lists every scope a program's key may hold exactly once for an Owner", () => {
    expect(listed({ canCreate: true, canReadUsage: true, role: "owner" }).sort()).toEqual(SCOPES.filter((s) => !AFTER_YES_SCOPES.includes(s)).sort());
  });

  it("leaves out what a Member is not offered", () => {
    const member = listed({ canCreate: true, canReadUsage: false, role: "member" });
    for (const s of ["usage:read", "tags:write", "feeds:write", "workflows:run"] as const) expect(member).not.toContain(s);
  });

  it("shows no group without a scope", () => {
    const groups = offeredScopeGroups({ canCreate: false, canReadUsage: false, role: "guest" });
    expect(groups.every((g) => g.scopes.length > 0)).toBe(true);
    for (const s of CREATING_SCOPES) expect(groups.flatMap((g) => g.scopes)).not.toContain(s);
  });
});
