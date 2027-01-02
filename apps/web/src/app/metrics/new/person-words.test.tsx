import { describe, expect, it } from "vitest";
import { newPeopleFrom } from "./new-people";
import { newPersonOutcome, newPersonRole, personWords } from "./person-words";

const trial = { mayAddNew: true, companyDomain: "co.test", trial: { open: false }, contacts: {}, roles: {} };

describe("what New metric says about a new person", () => {
  it("tells a colleague's address from another, and never names a trial", () => {
    expect(newPersonOutcome("anna@CO.test", trial)).toBe("invited_and_asked");
    expect(newPersonOutcome("ben@other.test", trial)).toBe("waiting");
    expect(newPersonOutcome("ben@other.test", { ...trial, trial: { open: true } })).toBe("invited");
    expect(newPersonOutcome("ben@other.test", undefined)).toBe("asked");
    expect(personWords("Ben", "waiting")).toBe("Ben is written down and will be asked later.");
    expect(personWords("Ben", "waiting", newPersonRole("ben@other.test", trial))).toBe("Ben will join as a Guest. Ben is written down and will be asked later.");
    expect(newPersonRole("anna@co.test", trial)).toBe("member");
    // Outside a trial they are invited and asked; who may not invite is promised nothing.
    const outside = { ...trial, trial: null };
    expect(newPersonOutcome("ben@other.test", outside)).toBe("invited_and_asked");
    expect(newPersonRole("ben@other.test", outside)).toBe("guest");
    expect(newPersonRole("ben@other.test", { ...outside, mayAddNew: false })).toBeUndefined();
  });
  it("promises no request with the box unticked", () => {
    for (const outcome of ["asked", "invited_and_asked", "invited", "waiting", "added"] as const) {
      const words = personWords("Ben", outcome, undefined, true);
      expect(words).toContain("No request is sent.");
      expect(words).not.toMatch(/asked/);
    }
  });
  it("reads only JSON of a bounded size", () => {
    expect(newPeopleFrom('[{"name":"A","email":"a@b.test"}]')).toHaveLength(1);
    for (const bad of [null, "", "{", "x".repeat(20001)]) expect(newPeopleFrom(bad)).toEqual([]);
  });
});
