// The build stamps the release date into a generated file (spec 0087 D11): a bad value must fail the build, never become the date.
import { describe, expect, it } from "vitest";
// @ts-expect-error a plain .mjs build script without types
import { stampSource } from "../../../scripts/stamp-release-date.mjs";
import { BUILD_RELEASE_DATE } from "./ziffr-version";

describe("stamp-release-date", () => {
  it("writes a real date as the constant, and nothing for an empty value", () => {
    expect(stampSource("2026-12-06")).toContain('STAMPED_RELEASE_DATE: string | null = "2026-12-06";');
    expect(stampSource("")).toContain("STAMPED_RELEASE_DATE: string | null = null;");
  });
  it.each(["0000-00-00", "2026-02-30", "2026-1-1", "garbage", '2026-12-06";process.exit()//'])("refuses %j", (bad) => {
    expect(() => stampSource(bad)).toThrow(/not a real date/);
  });
  it("leaves an unstamped source build covered", () => {
    expect(BUILD_RELEASE_DATE).toBeNull();
  });
});
