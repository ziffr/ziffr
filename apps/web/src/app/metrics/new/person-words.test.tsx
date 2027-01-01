import { describe, expect, it } from "vitest";
import { newPeopleFrom } from "./new-people";
import { newPersonOutcome, personWords } from "./person-words";

const trial = { mayAddNew: true, trial: { open: false, companyDomain: "co.test" }, contacts: {} };

describe("what New metric says about a new person", () => {
  it("tells a colleague's address from another, and never names a trial", () => {
    expect(newPersonOutcome("anna@CO.test", trial)).toBe("invited_and_asked");
    expect(newPersonOutcome("ben@other.test", trial)).toBe("waiting");
    expect(newPersonOutcome("ben@other.test", { ...trial, trial: { ...trial.trial, open: true } })).toBe("invited");
    expect(newPersonOutcome("ben@other.test", undefined)).toBe("asked");
    expect(personWords("Ben", "waiting")).toBe("Ben is written down and will be asked later.");
  });
  it("reads only JSON of a bounded size", () => {
    expect(newPeopleFrom('[{"name":"A","email":"a@b.test"}]')).toHaveLength(1);
    for (const bad of [null, "", "{", "x".repeat(20001)]) expect(newPeopleFrom(bad)).toEqual([]);
  });
});
