import { describe, expect, it } from "vitest";
import { quotedWords } from "./quoted-words";

describe("quoting a person's words back to them", () => {
  it("keeps ordinary words, on one line", () => {
    expect(quotedWords("Two deals\nmoved to Q1.")).toBe("“Two deals moved to Q1.”");
  });

  it("is never a link, a mention, a command or markup", () => {
    const said = quotedWords("*ping* @anna <!channel> see https://evil.example/x and evil.com or /start #all `x`");
    for (const bad of ["https://", "evil.com", "@anna", "<", ">", "*", "`", " /start", "#all"]) expect(said).not.toContain(bad);
  });

  it("breaks every address, also without a scheme or behind a sign, and drops control characters", () => {
    const said = quotedWords("evil.shop evil.zip //evil.example 1.2.3.4/x -/start a\u0000b\u0007c");
    for (const bad of ["evil.shop", "evil.zip", "evil.example", "1.2.3.4", "-/start", "\u0000", "\u0007"]) expect(said).not.toContain(bad);
    expect(said).toContain("abc");
  });

  it("is cut when long", () => {
    expect(quotedWords("a".repeat(300))).toBe(`“${"a".repeat(200)}…”`);
  });
});
