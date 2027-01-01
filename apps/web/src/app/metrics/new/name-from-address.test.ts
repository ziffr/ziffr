import { describe, expect, it } from "vitest";
import { nameFromAddress } from "./name-from-address";

describe("the name an address fills in", () => {
  it("takes one string, cleaned and cut", () => {
    expect(nameFromAddress("New customers")).toBe("New customers");
    expect(nameFromAddress(" a\u0000b\n ")).toBe("a b");
    expect(nameFromAddress("x".repeat(500))).toHaveLength(120);
  });

  it("takes nothing else", () => {
    expect(nameFromAddress(undefined)).toBe("");
    expect(nameFromAddress(["a", "b"])).toBe("");
  });
});
