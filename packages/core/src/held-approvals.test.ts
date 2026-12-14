// The shape rules and the words of deciding held values together (GLOSSARY: Approval, Held value; spec 0107, #2580).
import { describe, expect, it } from "vitest";
import { cleanHeldIds, heldDecisionWords, MOST_HELD_TOGETHER } from "./held-approvals";

describe("cleanHeldIds", () => {
  it("keeps whole positive numbers once each", () => {
    expect(cleanHeldIds([3, 1, 3])).toEqual([3, 1]);
  });
  it.each([[null], [[]], [["1"]], [[1.5]], [[0]], [[-2]], [[Number.NaN]], [[Number.MAX_SAFE_INTEGER + 2]], ["1"]])("refuses %j", (input) => {
    expect(() => cleanHeldIds(input)).toThrow(/one to 100/);
  });
  it("refuses more than 100 and accepts exactly 100", () => {
    expect(() => cleanHeldIds(Array.from({ length: MOST_HELD_TOGETHER + 1 }, (_, i) => i + 1))).toThrow();
    expect(cleanHeldIds(Array.from({ length: MOST_HELD_TOGETHER }, (_, i) => i + 1))).toHaveLength(100);
  });
});

describe("heldDecisionWords", () => {
  it("says what was done and what was left", () => {
    expect(heldDecisionWords("approve", { decided: 3, changed: 0, refused: 0 }, null)).toBe("Approved 3 values.");
    expect(heldDecisionWords("approve", { decided: 1, changed: 1, refused: 0 }, null)).toBe("Approved 1 value. 1 value changed or was already decided, so it was left for you to look at again.");
    expect(heldDecisionWords("reject", { decided: 0, changed: 2, refused: 1 }, "Nobody approves their own value")).toBe("Nothing was rejected. 2 values changed or were already decided, so they were left for you to look at again. 1 value could not be rejected: Nobody approves their own value.");
  });
});
