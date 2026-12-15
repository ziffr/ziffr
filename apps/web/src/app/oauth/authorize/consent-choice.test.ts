// The mapping from the consent screen's two lists to permissions per Workspace (GLOSSARY: Access Key): a narrowed
// permission never reaches a Workspace it was not ticked for, and none reaches a Workspace that does not offer it.
import { describe, expect, it } from "vitest";
import { allowedLine, blocker, isNarrowed, narrow, offeredScopes, rows, selectAllScopes, selectAllWorkspaces, widen, type Choice, type ConsentWorkspace } from "./consent-choice";

const ws = (id: string, canCreate = true): ConsentWorkspace => ({ id, name: id.toUpperCase(), canCreate });
const all = [ws("a"), ws("b"), ws("c")];
const start: Choice = { workspaces: ["a"], scopes: ["metrics:read"], only: {} };
const every = ["a", "b", "c"];

describe("the two lists to permissions per Workspace", () => {
  it("grants on load only the starting permissions in the one ticked Workspace", () => {
    expect(rows(all, start)).toEqual([{ id: "a", scopes: ["metrics:read"] }]);
    expect(allowedLine(all, start)).toBe("Allows 1 permission in 1 Workspace.");
    expect(blocker(all, start, 10)).toBeNull();
  });

  it("applies a ticked permission to all ticked Workspaces", () => {
    const c: Choice = { workspaces: ["b", "a"], scopes: ["values:submit", "metrics:read"], only: {} };
    expect(rows(all, c)).toEqual([{ id: "a", scopes: ["metrics:read", "values:submit"] }, { id: "b", scopes: ["metrics:read", "values:submit"] }]);
    expect(isNarrowed(all, c, "values:submit")).toBe(false);
  });

  it("keeps a narrowed permission out of the other Workspaces, also ones ticked later", () => {
    let c: Choice = { workspaces: ["a", "b"], scopes: ["metrics:read", "metrics:write"], only: {} };
    c = narrow(all, c, "metrics:write", "b", false);
    c = { ...c, workspaces: every };
    expect(rows(all, c).map((r) => r.scopes)).toEqual([["metrics:read", "metrics:write"], ["metrics:read"], ["metrics:read"]]);
    expect(isNarrowed(all, c, "metrics:write")).toBe(true);
    expect(allowedLine(all, c)).toBe("Allows 2 permissions in 3 Workspaces, some of them narrowed.");
  });

  it("is no longer narrowed once every Workspace is back", () => {
    const c: Choice = { workspaces: ["a", "b"], scopes: ["metrics:write"], only: {} };
    expect(narrow(all, narrow(all, { ...c, workspaces: every }, "metrics:write", "a", false), "metrics:write", "a", true).only).toEqual({});
    expect(widen(narrow(all, c, "metrics:write", "a", false), "metrics:write").only).toEqual({});
  });

  it("keeps a Workspace left out even after it was unticked and another ticked again", () => {
    let c: Choice = { workspaces: every, scopes: ["metrics:write"], only: {} };
    c = narrow(all, c, "metrics:write", "c", false);
    c = { ...c, workspaces: ["a", "b"] };
    c = narrow(all, narrow(all, c, "metrics:write", "a", false), "metrics:write", "a", true);
    expect(rows(all, { ...c, workspaces: every }).find((r) => r.id === "c")?.scopes).toEqual([]);
  });

  it("never grants what a Workspace does not offer", () => {
    const mixed = [ws("a"), ws("b", false)];
    const c: Choice = { workspaces: ["a", "b"], scopes: ["metrics:read", "metrics:write", "values:approve"], only: { "metrics:write": ["a", "b"] } };
    expect(rows(mixed, c)).toEqual([{ id: "a", scopes: ["metrics:read", "metrics:write"] }, { id: "b", scopes: ["metrics:read"] }]);
    expect(offeredScopes([ws("b", false)])).not.toContain("metrics:write");
    expect(offeredScopes(all)).not.toContain("values:approve");
  });

  it("says why Connect cannot be pressed", () => {
    expect(blocker(all, { ...start, workspaces: [] }, 10)).toBe("Tick at least one Workspace.");
    expect(blocker(all, { ...start, workspaces: every }, 2)).toBe("Tick at most 2 Workspaces.");
    expect(blocker(all, { ...start, workspaces: ["a", "b"], only: { "metrics:read": ["a"] } }, 10)).toContain("Nothing is allowed in B.");
    expect(blocker([ws("a")], { ...start, scopes: [] }, 10)).toBe("Tick at least one permission.");
  });

  it("selects all Workspaces up to the limit, keeping the ticked ones", () => {
    expect(selectAllWorkspaces(all, { ...start, workspaces: ["c"] }, 2).workspaces).toEqual(["c", "a"]);
    expect(selectAllWorkspaces(all, start, 10).workspaces).toEqual(every);
  });
});

describe("Select all for permissions", () => {
  it("leaves out the ones that tell or send to other people, and keeps one already ticked", () => {
    const listed = offeredScopes(all);
    const picked = selectAllScopes(listed, ["metrics:read"]);
    for (const s of ["actions:ask", "actions:write", "decks:send", "metrics:edit", "workflows:write"] as const) expect(picked).not.toContain(s);
    expect(picked).toContain("metrics:read");
    expect(picked).toContain("dashboards:write");
    expect(selectAllScopes(listed, ["actions:ask"])).toContain("actions:ask");
  });
});
