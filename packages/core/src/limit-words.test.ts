import { describe, expect, it } from "vitest";
import { tooSmallWords } from "./limit-words";

describe("tooSmallWords", () => {
  const workspace = { max: 25, count: 20 };
  it("names the plan and the numbers", () => {
    expect(tooSmallWords({ planName: "Free", workspace, pool: null }, 18)).toBe("Your Free plan holds 25 Metrics and you have 20. This Starter Kit needs 18.");
  });
  it("says the limit where no plan has a name", () => {
    expect(tooSmallWords({ planName: null, workspace, pool: null }, 18)).toBe("The limit is 25 Metrics and you have 20. This Starter Kit needs 18.");
  });
  it("names the Organisation's pool where it has the least room", () => {
    expect(tooSmallWords({ planName: "Team", workspace, pool: { max: 100, left: 2 } }, 18)).toBe("Your Organisation holds 100 Metrics in all its Workspaces and has room for 2 more. This Starter Kit needs 18.");
    expect(tooSmallWords({ planName: "Team", workspace, pool: { max: 100, left: 50 } }, 18)).toMatch(/^Your Team plan/);
  });
});
