// The "Of" column wording of the Deletions list (GLOSSARY: Workspace Deletion Request).
import { describe, expect, it } from "vitest";
import { ofWhat } from "./of-what";

describe("ofWhat", () => {
  it("says Account, Workspace, and counts the Workspaces that go with an account", () => {
    expect(ofWhat({ kind: "person", mode: "account_only", workspaces: 0 })).toBe("Account");
    expect(ofWhat({ kind: "person" })).toBe("Account");
    expect(ofWhat({ kind: "workspace" })).toBe("Workspace");
    expect(ofWhat({ kind: "person", mode: "account_and_workspaces", workspaces: 1 })).toBe("Account and 1 Workspace");
    expect(ofWhat({ kind: "person", mode: "account_and_workspaces", workspaces: 3 })).toBe("Account and 3 Workspaces");
  });
});
