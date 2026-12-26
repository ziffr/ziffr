// The sign-up words of a Partner Code (GLOSSARY: Partner Code, Partner Lead).
import { describe, expect, it } from "vitest";
import { partnerWords } from "./partner-words";

describe("partnerWords", () => {
  it("says what the partner is told, and that the name is not", () => {
    expect(partnerWords("ACME-7")).toContain("The partner sees the day you signed up and whether you have a paid plan, not your name.");
  });
});
