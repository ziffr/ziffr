// Which Marketplace versions a search listed (spec 0072, GLOSSARY: Marketplace, Pack).
import { describe, expect, it, vi } from "vitest";

describe("the listed Marketplace versions", () => {
  it("are one list for every copy of the module, so a page's search counts for the action that draws its cards", async () => {
    const page = await import("./marketplace-listed");
    vi.resetModules();
    const action = await import("./marketplace-listed");
    expect(action).not.toBe(page);
    page.rememberListed("https://market.example.com", [{ id: "ziffr/saas-metrics", version: "1.2.0" }]);
    expect(action.wasListed("https://market.example.com", "ziffr/saas-metrics", "1.2.0")).toBe(true);
    action.forgetListed();
    expect(page.wasListed("https://market.example.com", "ziffr/saas-metrics", "1.2.0")).toBe(false);
  });
});
