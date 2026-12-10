// The conformance comparison (spec 0098 ticket 13) can fail: one difference of each class is put in, and exactly that one is named.
import { describe, expect, it } from "vitest";
import { compareConformance, conformanceWords, type FoundVisit, type WantedMetric, type WantedWorkspace, type Words } from "./showcase-conformance-compare";

const words: Words = { role: (r) => ({ owner: "Owner", admin: "Admin", member: "Member", guest: "Guest" })[r] ?? r, format: (m, v) => `${v.toFixed(0)} ${m.unit}` };
const metric = (name: string, extra: Partial<WantedMetric> = {}): WantedMetric => ({
  name, unit: "€", format: "number", decimals: 0, unitPosition: "after", period: "month", polarity: "higher", aggregation: "last",
  values: [{ period: "2026-01-01", value: 10 }, { period: "2026-02-01", value: 12 }], sources: { "2026-02-01": "web_form" }, targets: {}, offeredBy: null, ...extra,
});
const vars = { "--primary": "light-dark(#1F4E79, #7FA6F0)" };
const wanted = (): WantedWorkspace[] => [{
  slug: "fund", id: "ws-1", name: "Fund", metrics: [metric("ARR")], dashboards: [{ name: "Overview", widgets: [{ view: "line", metrics: ["ARR"] }] }], groups: [{ name: "Team", members: ["a@x"] }],
  look: { vars, fonts: ["Inter"], logoAddress: "/api/brand/logo/ws-1/abc", logoSha256: "aa", logoType: "image/png", tokens: {} },
  people: [
    { id: "p1", name: "Ann", email: "a@x", role: "admin", metrics: [metric("ARR")], offered: [metric("Churn", { offeredBy: "Alder" })], dashboards: ["Overview"] },
    { id: "p2", name: "Bo", email: "b@x", role: "member", metrics: [metric("ARR")], offered: [], dashboards: ["Overview"] },
  ],
}];
const visit = (person: string): FoundVisit => ({
  workspace: "fund", person,
  metrics: [{ name: "ARR", slug: "arr", latest: "12 €", target: null, unit: "€", period: "month", values: [{ period: "2026-01-01", value: 10, source: "x" }, { period: "2026-02-01", value: 12, source: "web_form" }] }],
  offered: person === "a@x" ? [{ name: "Churn", from: "Alder" }] : [],
  dashboards: [{ name: "Overview", metrics: ["ARR"] }],
  people: [{ name: "Ann", role: "Admin" }, { name: "Bo", role: "Member" }],
  groups: ["Team"],
  look: { vars: { ...vars }, fonts: ["Inter"], logoSrc: "/api/brand/logo/ws-1/abc", logoSha256: "aa" },
  sidewaysScroll: { light: false, dark: false },
});
const run = (mutate: (v: FoundVisit[]) => void) => {
  const v = [visit("a@x"), visit("b@x")];
  mutate(v);
  return compareConformance("t", wanted(), v, words);
};

describe("compareConformance", () => {
  it("passes when the browser shows what the file says, and counts what it compared", () => {
    const r = run(() => undefined);
    expect(r.differences).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.total).toBeGreaterThan(30);
    expect(conformanceWords(r)[0]).toMatch(/shows what the file says/);
  });
  it("does not expect a stored latest value or a downloaded unit from a Derived Metric", () => {
    const w = wanted();
    for (const p of w[0]!.people) p.metrics = [metric("ARR", { derived: true, values: [] })];
    w[0]!.metrics = [metric("ARR", { derived: true, values: [] })];
    const v = [visit("a@x"), visit("b@x")];
    for (const x of v) x.metrics = [{ name: "ARR", slug: "arr", latest: "7 %", target: null, unit: null, period: null, values: [] }];
    expect(compareConformance("t", w, v, words).differences).toEqual([]);
  });
  it("expects a Total to show the add-up of its parts, and names a wrong one", () => {
    const w = wanted();
    for (const p of w[0]!.people) p.metrics = [metric("ARR", { values: [], totalLatest: 12 })];
    w[0]!.metrics = [metric("ARR", { values: [], totalLatest: 12 })];
    const ok = [visit("a@x"), visit("b@x")];
    for (const x of ok) x.metrics = [{ name: "ARR", slug: "arr", latest: "12 €", target: null, unit: null, period: null, values: [] }];
    expect(compareConformance("t", w, ok, words).differences).toEqual([]);
    ok[0]!.metrics![0]!.latest = "13 €";
    expect(compareConformance("t", w, ok, words).differences.map((d) => d.path)).toEqual(["fund / Ann ARR latest"]);
  });
  it("names a wrong colour", () => {
    const r = run((v) => { v[0]!.look!.vars["--primary"] = "light-dark(#1F4E7A, #7FA6F0)"; });
    expect(r.differences.map((d) => d.path)).toEqual(["fund / Ann --primary"]);
  });
  it("names a changed logo byte", () => {
    const r = run((v) => { v[1]!.look!.logoSha256 = "ab"; });
    expect(r.differences.map((d) => d.path)).toEqual(["fund / Bo logo bytes (SHA-256)"]);
  });
  it("names a missing Metric", () => {
    const r = run((v) => { v[0]!.metrics = []; });
    expect(r.differences.map((d) => d.path)).toEqual(["fund / Ann Metric: ARR"]);
  });
  it("names a Metric of another Workspace that leaked, as not there", () => {
    const r = run((v) => { v[1]!.metrics!.push({ name: "Secret", slug: "secret", latest: "1", target: null, unit: null, period: null, values: null }); });
    expect(r.differences).toEqual([{ path: "fund / Bo Metric: Secret", expected: "not there", found: "there" }]);
  });
  it("names a wrong value", () => {
    const r = run((v) => { v[0]!.metrics![0]!.values![1]!.value = 13; });
    expect(r.differences.map((d) => d.path)).toEqual(["fund / Ann ARR value 2026-02-01"]);
  });
  it("names a wrong role", () => {
    const r = run((v) => { v[1]!.people![0]!.role = "Owner"; });
    expect(r.differences.map((d) => d.path)).toEqual(["fund / Bo role of Ann"]);
  });
  it("names an Offered Metric that is missing and one that is shown to someone it is not meant for", () => {
    const missing = run((v) => { v[0]!.offered = []; });
    expect(missing.differences.map((d) => d.path)).toEqual(["fund / Ann Offered Metric: Churn (from Alder)"]);
    const extra = run((v) => { v[1]!.offered = [{ name: "Churn", from: "Alder" }]; });
    expect(extra.differences.map((d) => d.path)).toEqual(["fund / Bo Offered Metric: Churn (from Alder)"]);
  });
  it("names a person without a visit and a screen that could not be read", () => {
    const r = compareConformance("t", wanted(), [visit("a@x")], words);
    expect(r.differences.map((d) => d.path)).toEqual(["fund / Bo visit"]);
    const u = run((v) => { v[0]!.dashboards = null; });
    expect(u.differences.map((d) => d.path)).toEqual(["fund / Ann dashboards"]);
  });
  it("names a wrong channel and sideways scroll", () => {
    const r = run((v) => { v[0]!.metrics![0]!.values![1]!.source = "slack"; v[1]!.sidewaysScroll!.dark = true; });
    expect(r.differences.map((d) => d.path)).toEqual(["fund / Ann ARR channel 2026-02-01", "fund / Bo sideways scroll at 390 wide, dark"]);
  });

  describe("offered tiles on a dashboard (spec 0100 ticket 11)", () => {
    const tile = (guest: boolean) => {
      const w = wanted();
      w[0]!.dashboards = [{ name: "Overview", widgets: [], offered: [{ view: "number", metrics: [metric("NRR", { offeredBy: "Alder" })] }, { view: "line", metrics: [metric("ARR", { offeredBy: "Alder" }), metric("ARR", { offeredBy: "Birch" })] }] }];
      w[0]!.people[1]!.role = guest ? "guest" : "member";
      return w;
    };
    const shown = ["NRR", "12 €", "Offered by Alder, owner Ann", "ARR, from 2 Workspaces", "Alder", "Birch", "Offered by Alder, Birch"];
    const check = (w: WantedWorkspace[], lines: string[], annLines: string[] = lines) => {
      const v = [visit("a@x"), visit("b@x")];
      for (const x of v) { x.people = [{ name: "Ann", role: "Admin" }, { name: "Bo", role: w[0]!.people[1]!.role === "guest" ? "Guest" : "Member" }]; x.dashboards = [{ name: "Overview", metrics: x.person === "a@x" ? annLines : lines }]; x.metrics = [{ name: "ARR", slug: "arr", latest: "12 €", target: null, unit: "€", period: "month", values: [{ period: "2026-01-01", value: 10, source: "x" }, { period: "2026-02-01", value: 12, source: "web_form" }] }]; }
      return compareConformance("t", w, v, words).differences.map((d) => d.path);
    };
    it("passes when each person sees the value and the source, and a Guest only \"Not available\"", () => {
      expect(check(tile(false), shown)).toEqual([]);
      expect(check(tile(true), ["Not available", "Not available"], shown)).toEqual([]);
    });
    it("names a wrong value and a missing source", () => {
      expect(check(tile(false), ["NRR", "13 €", "Offered by Alder", "Offered by Alder"])).toEqual(["fund / Ann dashboard Overview: NRR newest value", "fund / Ann dashboard Overview: ARR + ARR source Birch", "fund / Ann dashboard Overview: ARR + ARR title", "fund / Ann dashboard Overview: legend names Alder", "fund / Ann dashboard Overview: legend names Birch", "fund / Bo dashboard Overview: NRR newest value", "fund / Bo dashboard Overview: ARR + ARR source Birch", "fund / Bo dashboard Overview: ARR + ARR title", "fund / Bo dashboard Overview: legend names Alder", "fund / Bo dashboard Overview: legend names Birch"]);
    });
    it("names a title and a legend that do not say which companies the widget draws", () => {
      const p = check(tile(false), ["NRR", "12 €", "Offered by Alder", "ARR", "Alder", "Offered by Alder, Birch"]);
      expect(p).toEqual(expect.arrayContaining(["fund / Bo dashboard Overview: ARR + ARR title", "fund / Bo dashboard Overview: legend names Birch"]));
      expect(p).not.toContain("fund / Bo dashboard Overview: legend names Alder");
    });
    it("names a Guest who is shown a number, a name or a source", () => {
      const p = check(tile(true), ["Not available", "NRR", "12 €", "Offered by Alder"], shown);
      expect(p).toEqual(expect.arrayContaining(["fund / Bo dashboard Overview: a Guest sees no source", "fund / Bo dashboard Overview: a Guest sees no name of NRR", "fund / Bo dashboard Overview: a Guest sees no number of NRR"]));
    });
    it("names a Guest who is shown the title or a company name", () => {
      const p = check(tile(true), ["Not available", "Not available", "ARR, from 2 Workspaces", "Birch"], shown);
      expect(p).toEqual(expect.arrayContaining(["fund / Bo dashboard Overview: a Guest sees no title ARR, from 2 Workspaces", "fund / Bo dashboard Overview: a Guest sees no company Birch"]));
    });
    it("names an offered line on a dashboard that holds no offered widget", () => {
      const v = [visit("a@x"), visit("b@x")];
      v[0]!.dashboards = [{ name: "Overview", metrics: ["ARR", "Offered by Alder"] }];
      expect(compareConformance("t", wanted(), v, words).differences.map((d) => d.path)).toEqual(["fund / Ann dashboard Overview: no offered tile"]);
    });
  });
});
