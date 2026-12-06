// The name a new Organisation gets (GLOSSARY: Organisation; ticket #2117).
import { describe, expect, it } from "vitest";
import { defaultOrganisationName } from "./organisations";

describe("defaultOrganisationName", () => {
  it("uses the person's display name", () => { expect(defaultOrganisationName("  Ada Lovelace ")).toBe("Ada Lovelace's Organisation"); });
  it("falls back to plain words", () => {
    for (const v of [null, undefined, "", "   "]) expect(defaultOrganisationName(v)).toBe("Your Organisation");
  });
  it("keeps a long name within the limit", () => { expect([...defaultOrganisationName("x".repeat(200))].length).toBeLessThanOrEqual(80); });
  it("does not use hidden characters, an email local part or the placeholder", () => {
    expect(defaultOrganisationName("Ada \u202eLovelace")).toBe("Your Organisation");
    expect(defaultOrganisationName("Ada\u200b")).toBe("Your Organisation");
    expect(defaultOrganisationName("ada.lovelace", "Ada.Lovelace@example.com")).toBe("Your Organisation");
    expect(defaultOrganisationName("New person")).toBe("Your Organisation");
    expect(defaultOrganisationName("Ada", "ada.lovelace@example.com")).toBe("Ada's Organisation");
  });
});
