// Showcase File widening A (spec 0098): channels, submitters, targets, tags, names and Totals are checked, and the
// generator's channel mix and recording days are the same for the same seed.
import { describe, expect, it } from "vitest";
import { checkShowcase } from "./check.js";
import { valueFacts } from "./generate.js";

const person = (id: string, extra = {}) => ({ id, name: id, email: `${id}@x.invalid`, role: "member", ...extra });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const file = (metric: any, people: any[] = [person("ana", { role: "owner" }), person("bo")], more: any[] = []): any => ({
  format: "ziffr.showcase/1",
  organisation: { name: "Tiny" },
  workspaces: [{ slug: "tiny", name: "Tiny", people, metrics: [{ id: "sales", name: "Sales", ...metric }, ...more] }],
});
const paths = (v: unknown) => checkShowcase(v).mistakes.map((m) => m.path);

describe("the checker", () => {
  it("accepts every new field", () => {
    const f = file({ source: "slack", submittedBy: "bo", enteredBy: "ana", late: 10, tags: ["Region: North"], otherNames: ["Revenue"], targets: [{ at: 3, value: 90 }], projections: [{ at: 30, value: 120 }], submitters: ["bo"], periods: 24, points: [{ at: 2, value: 5, source: "mail", note: "One-off", recordedAt: "2026-01-04" }] },
      [person("ana", { role: "owner", mix: [{ source: "mail", percent: 70 }, { source: "slack", percent: 30 }] }), person("bo", { source: "teams" })]);
    expect(checkShowcase(f).mistakes).toEqual([]);
  });
  it("refuses an unknown channel, and WhatsApp", () => {
    expect(paths(file({ source: "fax" }))).toContain("workspaces[0].metrics[0].source");
    expect(paths(file({ points: [{ at: 0, source: "whatsapp" }], values: [1] }))).toContain("workspaces[0].metrics[0].points[0].source");
  });
  it("refuses entered-by equal to the submitter", () => {
    expect(paths(file({ submittedBy: "bo", enteredBy: "bo" }))).toContain("workspaces[0].metrics[0].enteredBy");
    expect(paths(file({ submittedBy: "bo", points: [{ at: 0, enteredBy: "bo" }], values: [1] }))).toContain("workspaces[0].metrics[0].points[0].enteredBy");
  });
  it("refuses a mix that is not 100, a missing person, a repeated target, too many tags and a Guest submitter", () => {
    expect(paths(file({}, [person("ana", { role: "owner", mix: [{ source: "mail", percent: 60 }] })]))).toContain("workspaces[0].people[0].mix");
    expect(paths(file({ enteredBy: "zed" }))).toContain("workspaces[0].metrics[0].enteredBy");
    expect(paths(file({ targets: [{ at: 1, value: 1 }, { at: 1, value: 2 }] }))).toContain("workspaces[0].metrics[0].targets[1].at");
    expect(paths(file({ tags: Array.from({ length: 13 }, (_, i) => `t${i}`) }))).toContain("workspaces[0].metrics[0].tags");
    expect(paths(file({ submitters: ["gus"] }, [person("ana", { role: "owner" }), person("gus", { role: "guest" })]))).toContain("workspaces[0].metrics[0].submitters[0]");
  });
  it("bounds positions, and keeps a Total free of values and of itself", () => {
    expect(paths(file({ periods: 6, points: [{ at: 9, note: "x" }] }))).toContain("workspaces[0].metrics[0].points[0].at");
    expect(paths(file({ totalOf: ["sales"] }))).toContain("workspaces[0].metrics[0].totalOf[0]");
    expect(paths(file({ totalOf: ["part"], values: [1] }, undefined, [{ id: "part", name: "Part" }]))).toContain("workspaces[0].metrics[0].totalOf");
  });
});

describe("valueFacts", () => {
  const ends = Array.from({ length: 24 }, (_, i) => `2025-${String((i % 12) + 1).padStart(2, "0")}-28`);
  const people = [{ id: "ana", mix: [{ source: "mail" as const, percent: 70 }, { source: "slack" as const, percent: 30 }] }];
  it("is the same for the same seed and mixes the channels", () => {
    const a = valueFacts({ seed: "s/x", ends, metric: { submittedBy: "ana", late: 20 }, people });
    expect(valueFacts({ seed: "s/x", ends, metric: { submittedBy: "ana", late: 20 }, people })).toEqual(a);
    const mail = a.filter((f) => f.source === "mail").length;
    expect(mail).toBeGreaterThan(8);
    expect(mail).toBeLessThan(24);
    expect(valueFacts({ seed: "s/y", ends, metric: { submittedBy: "ana", late: 20 }, people })).not.toEqual(a);
  });
  it("records a few days after the period, some late, and lets a point override", () => {
    const f = valueFacts({ seed: "s/x", ends, metric: { source: "api", late: 50, points: [{ at: 1, source: "teams", recordedAt: "2030-01-01", note: "n" }] }, people });
    expect(f[0].source).toBe("api");
    expect(f[1]).toMatchObject({ source: "teams", recordedAt: "2030-01-01", note: "n" });
    const gaps = f.map((x, i) => (Date.parse(x.recordedAt) - Date.parse(ends[i])) / 86_400_000);
    expect(gaps.filter((_, i) => i !== 1).every((g) => g >= 1 && g <= 21)).toBe(true);
    expect(gaps.some((g) => g >= 8)).toBe(true);
    expect(gaps.some((g) => g <= 4)).toBe(true);
  });
});

describe("the allowed range of a Metric (spec 0107)", () => {
  it("accepts a range, one end alone, and a file that states none", () => {
    expect(checkShowcase(file({ values: [1], allowedMin: 0, allowedMax: 100 })).mistakes).toEqual([]);
    expect(checkShowcase(file({ values: [1], allowedMax: 5 })).mistakes).toEqual([]);
    expect(checkShowcase(file({ values: [1] })).mistakes).toEqual([]);
  });
  it("refuses the lowest above the highest", () => {
    expect(paths(file({ values: [1], allowedMin: 10, allowedMax: 5 }))).toContain("workspaces[0].metrics[0].allowedMin");
  });
  it("refuses anything that is not a plain number of reasonable size", () => {
    for (const bad of ["5", null, true, [1], { a: 1 }, 1e13, -1e13, Number.POSITIVE_INFINITY]) {
      expect(checkShowcase(file({ values: [1], allowedMin: bad })).ok, String(bad)).toBe(false);
      expect(checkShowcase(file({ values: [1], allowedMax: bad })).ok, String(bad)).toBe(false);
    }
  });
  it("refuses a value the file states outside its own range, naming the Metric and the value", () => {
    const msg = (f: unknown) => checkShowcase(f).mistakes.map((x) => x.message).join("\n");
    expect(msg(file({ values: [50, 150], allowedMax: 100 }))).toMatch(/states the value 150.*at most 100/);
    expect(paths(file({ values: [50, 150], allowedMax: 100 }))).toContain("workspaces[0].metrics[0].values[1]");
    expect(paths(file({ values: [-1, 5], allowedMin: 0 }))).toContain("workspaces[0].metrics[0].values[0]");
    expect(paths(file({ periods: 6, level: 150, allowedMax: 100 }))).toContain("workspaces[0].metrics[0].level");
    expect(paths(file({ periods: 6, from: 10, to: 150, allowedMin: 0, allowedMax: 100 }))).toContain("workspaces[0].metrics[0].to");
    expect(paths(file({ values: [1, 2], points: [{ at: 1, value: 500 }], allowedMax: 100 }))).toContain("workspaces[0].metrics[0].points[0].value");
  });
  it("leaves files alone whose values sit inside the range, on the edge, or that state no range", () => {
    expect(checkShowcase(file({ values: [0, 100], allowedMin: 0, allowedMax: 100 })).mistakes).toEqual([]);
    expect(checkShowcase(file({ values: [500, -3] })).mistakes).toEqual([]);
  });
});
