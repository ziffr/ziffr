// The Analyze layout switch without a database (ticket #3180): off unless the setting says "new".
import { describe, expect, it } from "vitest";
import { INSTALLATION_SETTINGS } from "./installation-catalogue";
import { ANALYZE_LAYOUT_SETTING, newAnalyzeLayoutChosen } from "./analyze-layout-switch";

describe("newAnalyzeLayoutChosen", () => {
  it("is off by default and for anything but new", () => {
    expect(newAnalyzeLayoutChosen({})).toBe(false);
    expect(newAnalyzeLayoutChosen({ [ANALYZE_LAYOUT_SETTING]: "" })).toBe(false);
    expect(newAnalyzeLayoutChosen({ [ANALYZE_LAYOUT_SETTING]: "old" })).toBe(false);
    expect(newAnalyzeLayoutChosen({ [ANALYZE_LAYOUT_SETTING]: "true" })).toBe(false);
  });
  it("is on for new", () => {
    expect(newAnalyzeLayoutChosen({ [ANALYZE_LAYOUT_SETTING]: "new" })).toBe(true);
    expect(newAnalyzeLayoutChosen({ [ANALYZE_LAYOUT_SETTING]: " New " })).toBe(true);
  });
  it("is a setting of the Installation Settings page with no default value", () => {
    const s = INSTALLATION_SETTINGS.find((x) => x.name === ANALYZE_LAYOUT_SETTING);
    expect(s?.section).toBe("analyze");
    expect(s?.secret).toBe(false);
  });
});
