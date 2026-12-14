// The comparison of a Showcase File with the live Showcase (GLOSSARY: Showcase; spec 0098): a clean pair has no difference, and
// each class of difference is named with its path, what the file says and what was found.
import { describe, expect, it } from "vitest";
import { compareShowcase, verifyLines, type SideShowcase } from "./showcase-verify-compare";

/** A small Showcase: one Workspace, two people, a Group, two Metrics, a dashboard, Shares, a Theme and one Offer. */
function side(): SideShowcase {
  return {
    organisation: "Example Org", workspaceCount: 2,
    offers: [{ source: "a", metric: "Revenue", target: "b" }],
    workspaces: [
      {
        slug: "a", name: "Alpha", timeZone: "UTC", yearStart: 1, acceptsOffers: false,
        people: [{ email: "sara@x.a.invalid", name: "Sara", role: "admin" }, { email: "ben@x.a.invalid", name: "Ben", role: "member" }],
        groups: [{ name: "Finance", members: ["ben@x.a.invalid"] }],
        metrics: [
          { name: "Revenue", unit: "$", format: "currency", decimals: null, unitPosition: null, period: "month", polarity: "higher", aggregation: "last", formula: null, targetMin: null, targetMax: null, owner: "sara@x.a.invalid", values: [{ period: "2026-11-01", value: 10 }, { period: "2026-12-01", value: 12.5 }] },
          { name: "Margin", unit: "%", format: "percent", decimals: 1, unitPosition: null, period: "month", polarity: "higher", aggregation: "last", formula: "{Revenue} / 2", targetMin: null, targetMax: null, owner: null, values: [] },
        ],
        dashboards: [{ name: "Board", owner: null, widgets: [{ view: "number", metrics: ["Revenue"] }] }],
        shares: [{ of: "metric:Revenue", with: "person:ben@x.a.invalid", role: "viewer" }, { of: "dashboard:Board", with: "group:Finance", role: "viewer" }],
        seen: { "sara@x.a.invalid": { metrics: ["Revenue"], dashboards: [] }, "ben@x.a.invalid": { metrics: ["Revenue"], dashboards: ["Board"] } },
        theme: { name: "Look", tokens: { accent: "#0F5C54", fontHeading: "inter" }, logo: "data:image/png;base64,AAAA" },
      },
      { slug: "b", name: "Beta", timeZone: "UTC", yearStart: 1, acceptsOffers: true, people: [], groups: [], metrics: [], dashboards: [], shares: [], seen: {}, theme: { name: "Plain", tokens: {}, logo: null } },
    ],
  };
}
const clone = (s: SideShowcase): SideShowcase => JSON.parse(JSON.stringify(s));

describe("compareShowcase", () => {
  it("finds nothing between two equal sides, and counts every item", () => {
    const r = compareShowcase("t", side(), clone(side()));
    expect(r.differences).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.compared["Values"]).toBe(2);
    expect(r.compared["People"]).toBeGreaterThan(4);
    expect(r.total).toBeGreaterThan(40);
    expect(verifyLines(r).at(-1)).toBe("The live Showcase equals the file.");
  });

  it("lists what is not built, counted, and leaves a zero count out", () => {
    const r = compareShowcase("t", side(), side(), [{ what: "decks", count: 2, why: "not built" }, { what: "connectors", count: 0, why: "x" }]);
    expect(r.notCompared).toEqual([{ what: "decks", count: 2, why: "not built" }]);
    expect(verifyLines(r).join("\n")).toContain("Not compared: decks (2): not built");
  });

  /** One change to the live side; the report must name exactly that path. */
  const changed = (change: (s: SideShowcase) => void) => { const live = clone(side()); change(live); return compareShowcase("t", side(), live); };

  it("names a changed value", () => {
    const r = changed((s) => { s.workspaces[0]!.metrics[0]!.values[1]!.value = 12.51; });
    expect(r.differences).toEqual([{ path: "workspaces[a].metrics[Revenue].values[2026-12-01]", expected: "12.5", found: "12.51" }]);
    expect(r.ok).toBe(false);
  });

  it("names a missing value and an extra one", () => {
    const r = changed((s) => { s.workspaces[0]!.metrics[0]!.values.shift(); s.workspaces[0]!.metrics[0]!.values.push({ period: "2027-01-01", value: 1 }); });
    expect(r.differences.map((d) => d.path)).toEqual(["workspaces[a].metrics[Revenue].values[2026-11-01]", "workspaces[a].metrics[Revenue].values[2027-01-01]"]);
  });

  it("names a missing Metric", () => {
    const r = changed((s) => { s.workspaces[0]!.metrics.pop(); });
    expect(r.differences).toEqual([{ path: "workspaces[a].metrics[Margin]", expected: "there", found: "not there" }]);
  });

  it("names a changed Metric field, the formula and the owner", () => {
    const r = changed((s) => { const m = s.workspaces[0]!.metrics[1]!; m.formula = "{Revenue} / 3"; m.owner = "ben@x.a.invalid"; m.polarity = "lower"; });
    expect(r.differences.map((d) => d.path).sort()).toEqual(["workspaces[a].metrics[Margin].formula", "workspaces[a].metrics[Margin].owner", "workspaces[a].metrics[Margin].polarity"]);
  });

  it("names an extra person", () => {
    const r = changed((s) => { s.workspaces[0]!.people.push({ email: "eve@x.a.invalid", name: "Eve", role: "member" }); });
    expect(r.differences).toEqual([{ path: "workspaces[a].people[eve@x.a.invalid]", expected: "not there", found: "there" }]);
  });

  it("names a changed role and a changed Group member", () => {
    const r = changed((s) => { s.workspaces[0]!.people[1]!.role = "guest"; s.workspaces[0]!.groups[0]!.members = ["sara@x.a.invalid"]; });
    expect(r.differences.map((d) => d.path).sort()).toEqual(["workspaces[a].groups[Finance].members[ben@x.a.invalid]", "workspaces[a].groups[Finance].members[sara@x.a.invalid]", "workspaces[a].people[ben@x.a.invalid].role"]);
  });

  it("names a wrong colour and a changed logo", () => {
    const colour = changed((s) => { s.workspaces[0]!.theme.tokens.accent = "#000000"; });
    expect(colour.differences).toEqual([{ path: "workspaces[a].theme.accent", expected: '"#0F5C54"', found: '"#000000"' }]);
    const logo = changed((s) => { s.workspaces[0]!.theme.logo = "data:image/png;base64,AAAB"; });
    expect(logo.differences.map((d) => d.path)).toEqual(["workspaces[a].theme.logo"]);
  });

  it("names a Share that was removed, and what the person then sees", () => {
    const r = changed((s) => { s.workspaces[0]!.shares.shift(); s.workspaces[0]!.seen["ben@x.a.invalid"]!.metrics = []; });
    expect(r.differences.map((d) => d.path)).toEqual(["workspaces[a].shares[metric:Revenue with person:ben@x.a.invalid as viewer]", "workspaces[a].sees[ben@x.a.invalid].metrics[Revenue]"]);
  });

  it("names a person who sees a dashboard they should not", () => {
    const r = changed((s) => { s.workspaces[0]!.seen["sara@x.a.invalid"]!.dashboards = ["Board"]; });
    expect(r.differences).toEqual([{ path: "workspaces[a].sees[sara@x.a.invalid].dashboards[Board]", expected: "not there", found: "there" }]);
  });

  it("names a renamed Workspace, a changed widget and a changed Offer", () => {
    const r = changed((s) => { s.workspaces[0]!.name = "Alpha 2"; s.workspaces[0]!.dashboards[0]!.widgets[0]!.view = "line"; s.offers[0]!.target = "c"; });
    expect(r.differences.map((d) => d.path).sort()).toEqual(["offers[a: Revenue to b]", "offers[a: Revenue to c]", "workspaces[a].dashboards[Board].widgets[0].view", "workspaces[a].name"]);
  });

  it("names the Organisation, an extra Workspace and the Workspace count", () => {
    const r = changed((s) => { s.organisation = "Other"; s.workspaceCount = 3; s.workspaces.push({ ...clone(side()).workspaces[1]!, slug: "z" }); });
    expect(r.differences.map((d) => d.path).sort()).toEqual(["organisation.name", "workspaceCount", "workspaces[z]"]);
  });

  it("prints every difference with expected and found", () => {
    const r = changed((s) => { s.workspaces[0]!.name = "Alpha 2"; });
    expect(verifyLines(r).join("\n")).toContain('workspaces[a].name: expected "Alpha", found "Alpha 2"');
  });

  it("compares the Allowed range only where the file states one", () => {
    const withRange = side();
    withRange.workspaces[0].metrics[0].allowedMin = 0; withRange.workspaces[0].metrics[0].allowedMax = 5;
    const live = clone(withRange);
    expect(compareShowcase("t", withRange, live).differences).toEqual([]);
    live.workspaces[0].metrics[0].allowedMax = 10;
    const r = compareShowcase("t", withRange, live);
    expect(r.differences.map((d) => d.path)).toEqual([expect.stringContaining("allowedMax")]);
    // A file that states none does not ask: the live side may hold one without a difference (peer standing never reads it).
    const none = side();
    const found = clone(none); found.workspaces[0].metrics[0].allowedMin = 1; found.workspaces[0].metrics[0].allowedMax = 2;
    expect(compareShowcase("t", none, found).differences).toEqual([]);
  });
});
