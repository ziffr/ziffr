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

  it("is cut when long", () => {
    expect(quotedWords("a".repeat(300))).toBe(`“${"a".repeat(200)}…”`);
  });
});
