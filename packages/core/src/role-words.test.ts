import { describe, expect, it } from "vitest";
import { WORKSPACE_ROLE_ORDER, WORKSPACE_ROLE_WORDS } from "./role-words";

describe("WORKSPACE_ROLE_WORDS", () => {
  it("has a name and its own sentence for every role in the order", () => {
    const lines = WORKSPACE_ROLE_ORDER.map((r) => WORKSPACE_ROLE_WORDS[r].line);
    expect(lines.every((l) => l.length > 20)).toBe(true);
    expect(new Set(lines).size).toBe(WORKSPACE_ROLE_ORDER.length);
    expect(WORKSPACE_ROLE_ORDER.every((r) => WORKSPACE_ROLE_WORDS[r].label)).toBe(true);
  });
});
