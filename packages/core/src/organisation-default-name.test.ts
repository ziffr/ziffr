// The name a new Organisation gets (GLOSSARY: Organisation; ticket #2117).
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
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
  // The database has the same rule in SQL; this reads the character classes of the newest definition there.
  it("refuses and trims the same characters as the database", () => {
    const folder = new URL("../../../supabase/migrations/", import.meta.url);
    const sql = readdirSync(folder).sort().map((f) => readFileSync(new URL(f, folder), "utf8")).filter((s) => s.includes("function organisation_default_name(")).at(-1)!;
    const js = (cls: string) => new RegExp(cls.replace(/\\U([0-9a-f]{8})/g, (_, h: string) => `\\u{${parseInt(h, 16).toString(16)}}`), "u");
    const hidden = js(/n ~ '(\[[^']+\])'/.exec(sql)![1]!);
    const space = js(/'\^(\[[^\]]+\])\+/.exec(sql)![1]!);
    // U+0000 cannot be stored as text in the database.
    const differ: string[] = [];
    for (let i = 1; i <= 0x10ffff; i++) {
      const c = String.fromCodePoint(i);
      if (/[\p{Cc}\p{Cf}]/u.test(c) !== hidden.test(c)) differ.push(`hidden ${i.toString(16)}`);
      if ((c.trim() === "") !== space.test(c)) differ.push(`space ${i.toString(16)}`);
    }
    expect(differ).toEqual([]);
  });
  it("refuses a tag character", () => { expect(defaultOrganisationName("Ada\u{e0041}")).toBe("Your Organisation"); });
});
