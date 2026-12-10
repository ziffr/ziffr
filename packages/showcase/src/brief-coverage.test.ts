// The coverage map of a Showcase File's brief (GLOSSARY: Showcase File): a requirement with no result is a mistake, an open
// question never is, and a hostile map is answered, not thrown at.
import { checkShowcase } from "./check.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const base = (): any => ({
  format: "ziffr.showcase/1",
  organisation: { name: "Tiny" },
  workspaces: [{ slug: "tiny", name: "Tiny", metrics: [{ id: "sales", name: "Sales", source: "web_form" }] }],
});
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const withBrief = (brief: unknown): any => ({ ...base(), brief });
const good = () => ({
  version: 1,
  requirements: [{ id: "R1", text: "Sales are a Metric", level: "must" }],
  openQuestions: [{ id: "O1", text: "Which currency?", reason: "postponed", owner: "Anna", assumption: "Euro (a guess)" }],
  coverage: [{ ref: "R1", results: ["workspaces[0].metrics[0]"] }, { ref: "O1", results: ["workspaces[0].metrics[0].source"] }],
});
const messages = (v: unknown) => checkShowcase(v).mistakes.map((m) => `${m.path}: ${m.message}`);

describe("the coverage map", () => {
  it("passes when every requirement has a result", () => {
    const r = checkShowcase(withBrief(good()));
    expect(r.mistakes).toEqual([]);
    expect(r.ok).toBe(true);
  });
  it("fails when a requirement has no result (drop it from the map)", () => {
    const b = good();
    b.coverage = b.coverage.filter((c) => c.ref !== "R1");
    const r = checkShowcase(withBrief(b));
    expect(r.ok).toBe(false);
    expect(r.mistakes.some((m) => m.path === "brief.requirements[0]" && /R1/.test(m.message))).toBe(true);
  });
  it("never fails for an open question, and warns when it has no line or no assumption", () => {
    const b = good();
    b.coverage = b.coverage.filter((c) => c.ref !== "O1");
    delete (b.openQuestions[0] as { assumption?: string }).assumption;
    const r = checkShowcase(withBrief(b));
    expect(r.ok).toBe(true);
    expect(r.warnings.some((w) => /O1/.test(w.message))).toBe(true);
  });
  it("accepts a named gap instead of a result", () => {
    const b = good();
    b.requirements.push({ id: "R2", text: "A live chat", level: "nice" });
    b.coverage.push({ ref: "R2", gap: "the format has no chat" } as never);
    expect(checkShowcase(withBrief(b)).ok).toBe(true);
  });
  it("fails for a line with both or neither of results and gap, a result that points nowhere, or an unknown number", () => {
    const b = good();
    b.coverage[0] = { ref: "R1", results: ["workspaces[0].metrics[0]"], gap: "x" } as never;
    expect(messages(withBrief(b)).join("\n")).toMatch(/results.*gap/);
    const c = good();
    c.coverage[0] = { ref: "R1", results: ["workspaces[0].metrics[9]"] } as never;
    expect(messages(withBrief(c)).join("\n")).toMatch(/nothing there/);
    const d = good();
    d.coverage.push({ ref: "R9", gap: "x" } as never);
    expect(messages(withBrief(d)).join("\n")).toMatch(/R9/);
  });
  it("fails for a number used twice", () => {
    const b = good();
    b.requirements.push({ id: "R1", text: "again", level: "should" });
    expect(messages(withBrief(b)).join("\n")).toMatch(/used twice/);
  });
});

describe("a hostile coverage map", () => {
  it("rejects prototype keys, odd ids and odd paths without throwing", () => {
    for (const path of ["__proto__.x", "constructor.prototype", "workspaces[0].__proto__", "a..b", "workspaces[99999].x", "x".repeat(500), "workspaces[0]['metrics']"]) {
      const b = good();
      b.coverage[0] = { ref: "R1", results: [path] } as never;
      const r = checkShowcase(withBrief(b));
      expect(r.ok).toBe(false);
    }
    for (const id of ["R0", "R01", "r1", "R1000", "__proto__", "R1\n"]) {
      const b = good();
      b.requirements[0] = { id, text: "x", level: "must" } as never;
      expect(checkShowcase(withBrief(b)).ok).toBe(false);
    }
  });
  it("caps the counts and the text, and refuses extra keys", () => {
    const many = Array.from({ length: 151 }, (_, i) => ({ id: `R${i + 1}`, text: "x", level: "must" }));
    expect(checkShowcase(withBrief({ version: 1, requirements: many })).ok).toBe(false);
    const lines = Array.from({ length: 251 }, () => ({ ref: "R1", gap: "x" }));
    expect(checkShowcase(withBrief({ version: 1, coverage: lines })).ok).toBe(false);
    const ten = Array.from({ length: 11 }, () => "workspaces[0].metrics[0]");
    expect(checkShowcase(withBrief({ ...good(), coverage: [{ ref: "R1", results: ten }] })).ok).toBe(false);
    expect(checkShowcase(withBrief({ ...good(), extra: 1 })).ok).toBe(false);
    expect(checkShowcase(withBrief({ ...good(), requirements: [{ id: "R1", text: "x".repeat(5000), level: "must" }] })).ok).toBe(false);
    expect(checkShowcase(withBrief({ ...good(), requirements: [{ id: "R1", text: "x", level: "urgent" }] })).ok).toBe(false);
  });
  it("refuses a path that starts anywhere but workspaces, themes or organisation", () => {
    for (const path of ["brief.requirements[0]", "brief", "meta.name", "format", "mode"]) {
      const b = good();
      b.coverage[0] = { ref: "R1", results: [path] } as never;
      expect(checkShowcase(withBrief(b)).ok, path).toBe(false);
    }
  });
  it("looks only in the expanded file, so a loop template does not count", () => {
    const f = withBrief(good());
    f.workspaces = [{ forEach: { in: [{ slug: "a", name: "A" }], as: "c" }, slug: "{c.slug}", name: "{c.name}", metrics: [{ id: "sales", name: "Sales", source: "web_form" }] }];
    const b = good();
    b.coverage[0] = { ref: "R1", results: ["workspaces[0].forEach"] } as never;
    f.brief = b;
    expect(checkShowcase(f).ok).toBe(false);
  });
  it("caps open questions at 100 and a path at 120 characters", () => {
    const qs = Array.from({ length: 101 }, (_, i) => ({ id: `O${i + 1}`, text: "x", reason: "unclear" }));
    expect(checkShowcase(withBrief({ version: 1, openQuestions: qs })).ok).toBe(false);
    const long = `workspaces${".metrics".repeat(20)}`;
    expect(long.length).toBeGreaterThan(120);
    expect(checkShowcase(withBrief({ ...good(), coverage: [{ ref: "R1", results: [long] }] })).ok).toBe(false);
  });
  it("never reaches into the prototype for a result", () => {
    const b = good();
    b.coverage[0] = { ref: "R1", results: ["workspaces[0].toString"] } as never;
    expect(checkShowcase(withBrief(b)).ok).toBe(false);
  });
});

describe("the arrival warning", () => {
  it("warns for a Metric with nothing about how it arrives, and never fails the check", () => {
    const f = withBrief({ version: 1 });
    delete f.workspaces[0].metrics[0].source;
    const r = checkShowcase(f);
    expect(r.ok).toBe(true);
    expect(r.warnings.some((w) => /how their numbers arrive|how its numbers arrive/.test(w.message) || /arrive/.test(w.message))).toBe(true);
  });
  it("is quiet when the Metric names its channel, and for a file without a brief", () => {
    expect(checkShowcase(withBrief({ version: 1 })).warnings).toEqual([]);
    const f = base();
    delete f.workspaces[0].metrics[0].source;
    expect(checkShowcase(f).warnings).toEqual([]);
  });
});
