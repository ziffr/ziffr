import { describe, expect, it } from "vitest";
import { COULD_NOT_CHECK, removalSaid } from "./share-sheet-words";

const words = () => "on a dashboard you cannot see";

describe("removalSaid", () => {
  it("says it could not check when the re-read failed, never that access is gone", () => {
    expect(removalSaid("Ben", "b", null, words)).toBe(COULD_NOT_CHECK);
  });
  it("names what is left, including a way through a dashboard the sharer cannot see", () => {
    const access = [{ personId: "b", level: "viewer" as const, ways: [{ kind: "on" as const, type: "dashboard" as const, hidden: true as const }] }];
    expect(removalSaid("Ben", "b", access, words)).toBe("Ben still sees this: on a dashboard you cannot see.");
  });
  it("says no longer only when the read worked and nothing is left", () => {
    expect(removalSaid("Ben", "b", [], words)).toBe("Ben no longer sees this.");
  });
});
