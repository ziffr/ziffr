// Showcase File widening C (spec 0098): decks, Packs of Ziffr's own and simulated Feeds are checked; a Feed Key shape, a paid or
// unknown Pack and a second Feed for one Metric are refused.
import { describe, expect, it } from "vitest";
import { checkShowcase } from "./check.js";

const person = (id: string, extra = {}) => ({ id, name: id, email: `${id}@x.invalid`, role: "member", ...extra });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const file = (more: any = {}): any => ({
  format: "ziffr.showcase/1",
  organisation: { name: "Tiny" },
  workspaces: [{
    slug: "tiny", name: "Tiny",
    people: [person("ana", { role: "owner" }), person("bo")],
    metrics: [{ id: "sales", name: "Sales", owner: "ana", periods: 12 }, { id: "leads", name: "Leads", owner: "ana", periods: 12 }],
    ...more,
  }],
});
const paths = (v: unknown) => checkShowcase(v).mistakes.map((m) => m.path);

describe("the checker, widening C", () => {
  it("accepts a deck with an owner, a Pack of Ziffr's own and a Feed", () => {
    const r = checkShowcase(file({
      decks: [{ name: "Board", owner: "bo", widgets: [{ view: "number", metric: "sales" }] }],
      packs: [{ pack: "ziffr/sales" }],
      feeds: [{ name: "CRM", system: "A CRM", metrics: ["sales"] }],
    }));
    expect(r.mistakes).toEqual([]);
  });

  it("refuses an unknown Pack, and says which are allowed", () => {
    const r = checkShowcase(file({ packs: [{ pack: "ziffr/saas-metric" }] }));
    const m = r.mistakes.find((x) => x.path.endsWith(".packs[0].pack"))!;
    expect(m).toBeDefined();
    expect(m.didYouMean).toBe("ziffr/saas-metrics");
  });

  it("refuses a paid or Marketplace Pack: only Packs that come with Ziffr are installed", () => {
    const r = checkShowcase(file({ packs: [{ pack: "acme/paid-pack" }] }));
    const m = r.mistakes.find((x) => x.path.endsWith(".packs[0].pack"))!;
    expect(m.message).toMatch(/paid Starter Kit|Marketplace/);
  });

  it("refuses a deck whose owner does not see a Metric the deck shows", () => {
    const decks = [{ name: "Board", owner: "bo", widgets: [{ view: "number", metric: "sales" }] }];
    expect(paths(file({ decks, shares: [] }))).toContain("workspaces[0].decks[0].owner");
    // Seeing it by a Share, by being asked for it, or by owning it is enough.
    expect(paths(file({ decks, shares: [{ metric: "sales", person: "bo" }] }))).not.toContain("workspaces[0].decks[0].owner");
    expect(paths(file({ decks, metrics: [{ id: "sales", name: "Sales", owner: "ana", submitters: ["bo"], periods: 12 }] }))).not.toContain("workspaces[0].decks[0].owner");
    // The fallback to the first Metrics counts as well.
    expect(paths(file({ decks: [{ name: "Board", owner: "bo" }], shares: [] }))).toContain("workspaces[0].decks[0].owner");
  });

  it("refuses a dashboard whose owner does not see a Metric on it", () => {
    const dashboards = [{ name: "Board", owner: "bo", widgets: [{ view: "number", metric: "sales" }] }];
    expect(paths(file({ dashboards, shares: [] }))).toContain("workspaces[0].dashboards[0].owner");
    expect(paths(file({ dashboards, shares: [{ metric: "sales", person: "bo" }] }))).not.toContain("workspaces[0].dashboards[0].owner");
    expect(paths(file({ dashboards: [{ ...dashboards[0], owner: "ana" }], shares: [] }))).not.toContain("workspaces[0].dashboards[0].owner");
  });

  it("refuses a Pack listed twice", () => {
    expect(paths(file({ packs: [{ pack: "ziffr/sales" }, { pack: "ziffr/sales" }] }))).toContain("workspaces[0].packs[1].pack");
  });

  it("refuses anything shaped like a Feed Key, in any field", () => {
    const key = `zk_${"a1b2c3d4e5f6"}_${"Abcdefghij_klmnopqrstuvwxyz0123456789-ABCDE"}`;
    expect(paths(file({ feeds: [{ name: key, metrics: ["sales"] }] })).length).toBeGreaterThan(0);
    expect(paths(file({ feeds: [{ name: "CRM", system: key, metrics: ["sales"] }] })).length).toBeGreaterThan(0);
    // A field named like a key is refused as well, and a Feed takes no field for one.
    expect(paths(file({ feeds: [{ name: "CRM", key: "x", metrics: ["sales"] }] })).length).toBeGreaterThan(0);
    expect(paths(file({ feeds: [{ name: "CRM", feedKey: "x", metrics: ["sales"] }] })).length).toBeGreaterThan(0);
  });

  it("refuses a Feed for a Metric that does not exist and one Metric brought by two Feeds", () => {
    expect(paths(file({ feeds: [{ name: "CRM", metrics: ["nope"] }] })).length).toBeGreaterThan(0);
    expect(paths(file({ feeds: [{ name: "A", metrics: ["sales"] }, { name: "B", metrics: ["sales"] }] }))).toContain("workspaces[0].feeds[1].metrics[0]");
  });
});
