// Ask again (GLOSSARY: Stuck with others): when the ten-minute rest is given back.
import { describe, expect, it } from "vitest";
import { givesBackClaim } from "./home-stuck";

describe("givesBackClaim", () => {
  it("gives the rest back when nothing was sent", () => {
    expect(givesBackClaim(false)).toBe(true);
    expect(givesBackClaim({ stopped: true })).toBe(true);
  });
  it("keeps it once a Prompt exists, also when the first way failed", () => {
    expect(givesBackClaim({})).toBe(false);
  });
});
