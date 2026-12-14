// The Runner says plainly that Offers are off instead of a bare "Forbidden" (GLOSSARY: Showcase File, Offer; spec 0100). No database:
// the refusal is stubbed.
import { describe, expect, it } from "vitest";
import { Forbidden } from "./actor";
import { refusalWords } from "./showcase-runner";

describe("refusalWords", () => {
  it("names ZIFFR_OFFERS when a bare Forbidden comes while Offers are off", () => {
    expect(refusalWords(new Forbidden(), false)).toBe("this Installation needs Offers switched on (ZIFFR_OFFERS) to build offered widgets.");
  });
  it("keeps every other message as it is", () => {
    expect(refusalWords(new Forbidden(), true)).toBe("Forbidden");
    expect(refusalWords(new Forbidden("Not found."), false)).toBe("Not found.");
    expect(refusalWords(new Error("The widget cap is reached."), false)).toBe("The widget cap is reached.");
    expect(refusalWords("x", false)).toBe("refused");
  });
});
