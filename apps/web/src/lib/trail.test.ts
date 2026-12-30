import { describe, expect, it } from "vitest";
import { parentOf, trailFor, type Nav } from "./trail";

const nav: Nav = {
  workspace: [{ href: "/team", label: "Members and Groups" }, { href: "/settings/workspace", label: "Settings" }],
  settings: [{ label: "Workspace", links: [{ href: "/settings/workspace", label: "General" }] }, { label: "Records", links: [{ href: "/changes", label: "Changes" }] }],
};

const words = (p: string, names?: Record<string, string>) => trailFor(p, names).map((s) => s.label).join(" > ");

describe("trailFor", () => {
  it("puts a Starter Kit's page right under the list, by its own name", () => {
    expect(words("/settings/starter-kits/kit/ziffr/sales", { "/settings/starter-kits/kit/ziffr/sales": "Sales" })).toMatch(/Starter Kits > Sales$/);
  });

  it("has none on the root page", () => expect(trailFor("/")).toEqual([]));
  it("starts at the root and keeps every step, linking the ones that are pages", () => {
    expect(words("/metrics/new/from-file")).toBe("Ziffr > Metrics > New metric > From a file");
    expect(trailFor("/metrics/new/from-file").map((s) => s.href)).toEqual(["/", "/metrics", "/metrics/new", null]);
  });
  it("uses the name a page told for an id or slug, and does not link a step that has no page", () => {
    expect(words("/decks/abc-123", { "/decks/abc-123": "Board deck" })).toBe("Ziffr > Decks > Board deck");
    expect(words("/settings/starter-kits/drafts/abc/about")).toBe("Ziffr > Settings > Starter Kits > Drafts > Details > About");
    expect(trailFor("/settings/starter-kits/drafts/abc/about").find((s) => s.label === "Settings")!.href).toBeNull();
  });
});

describe("trailFor with the sidebar", () => {
  it("puts a page where the sidebar does, not where its address is", () => {
    expect(words2("/changes")).toBe("Ziffr > Workspace > Settings > Records > Changes");
    expect(words2("/settings/workspace")).toBe("Ziffr > Workspace > Settings > General");
    expect(words2("/team")).toBe("Ziffr > Workspace > Members and Groups");
    expect(words2("/settings/plan")).toBe("Ziffr > Workspace > Settings > Plan");
    expect(words2("/metrics")).toBe("Ziffr > Metrics");
  });
  it("puts Starter Kits right under Ziffr where no list of the sidebar holds it, as it has an entry of its own", () => {
    expect(trailFor("/settings/starter-kits", {}, nav).map((s) => s.label)).toEqual(["Ziffr", "Starter Kits"]);
    expect(parentOf("/settings/starter-kits/installed/s1", nav)).toBe("/settings/starter-kits");
  });
  it("puts the person's own pages under Your settings, by the menu's own words", () => {
    const mine: Nav = { ...nav, yours: [{ href: "/settings/profile", label: "Profile" }, { href: "/settings/keys", label: "Access Keys" }] };
    const keys = trailFor("/settings/keys", {}, mine);
    expect(keys.map((s) => s.label)).toEqual(["Ziffr", "Your settings", "Access Keys"]);
    expect(keys.map((s) => s.href)).toEqual(["/", "/settings/profile", null]);
    expect(parentOf("/settings/keys", mine)).toBe("/settings/profile");
    expect(parentOf("/settings/profile", mine)).toBe("/");
    expect(trailFor("/settings/workspace", {}, mine).map((s) => s.label)).toEqual(["Ziffr", "Workspace", "Settings", "General"]);
  });
  it("never links the page that is open", () => expect(trailFor("/changes", {}, nav).at(-1)!.href).toBeNull());
});
const words2 = (p: string) => trailFor(p, {}, nav).map((s) => s.label).join(" > ");

describe("parentOf", () => {
  it("is the nearest step above that is a page", () => {
    expect(parentOf("/metrics/new/from-file")).toBe("/metrics/new");
    expect(parentOf("/settings/starter-kits/new")).toBe("/settings/starter-kits");
    expect(parentOf("/metrics")).toBe("/");
  });
});

// The views of the Server Section are one dynamic route whose pages all title themselves "Server".
describe("trail of the Server Section", () => {
  it("names the view, not the page title", () => {
    expect(trailFor("/server/access", { "/server/access": "Server" }).map((s) => s.label)).toEqual(["Ziffr", "Server", "Access"]);
  });
});
