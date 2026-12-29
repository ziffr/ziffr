import { describe, expect, it } from "vitest";
import { dogfoodDashboardUrl } from "./dogfood-link";

describe("dogfoodDashboardUrl", () => {
  it("takes a dashboard page here or an https address, and nothing else", () => {
    expect(dogfoodDashboardUrl("/dashboards/12")).toBe("/dashboards/12");
    expect(dogfoodDashboardUrl(" https://ziffr.example/dashboards/3 ")).toBe("https://ziffr.example/dashboards/3");
    for (const bad of [undefined, "", "//evil.example", "javascript:alert(1)", "http://ziffr.example", "https://a:b@ziffr.example", "/settings"]) expect(dogfoodDashboardUrl(bad)).toBeNull();
  });
});
