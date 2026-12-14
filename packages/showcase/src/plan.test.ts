// The plan and the plain-words difference (GLOSSARY: Showcase File; spec 0102 ticket 3).
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkShowcase } from "./check.js";
import { diffPlans, plan, planText, PLAN_BYTES } from "./plan.js";
import { run } from "./run.js";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const person = (id: string, role = "owner") => ({ id, name: id.toUpperCase(), email: `${id}@example.invalid`, role });
const base = (): Doc => ({
  format: "ziffr.showcase/1",
  meta: { name: "Orion", version: "1.0" },
  organisation: { name: "Orion Group" },
  themes: [{ name: "Orion", colors: { accent: "#B5122B" } }],
  workspaces: [
    {
      slug: "fund", name: "Fund", people: [person("ann"), person("bob", "member"), person("cy", "member")],
      metrics: [{ id: "arr", name: "ARR", shape: "steady-growth", seed: 7 }, { id: "churn", name: "Churn", shape: "flat" }],
      dashboards: [{ name: "Main", widgets: [{ metric: "arr" }] }], decks: [{ name: "Board", template: "quarterly-board" }],
      offers: [{ metrics: ["arr"], to: ["ops"] }],
    },
    { slug: "ops", name: "Ops", acceptsOffers: true, metrics: [{ id: "otd", name: "On-time", shape: "flat" }] },
  ],
});
const planOf = (doc: Doc) => {
  const r = checkShowcase(doc);
  expect(r.mistakes, JSON.stringify(r.mistakes)).toEqual([]);
  return plan(r.expanded!);
};
const diff = (change: (d: Doc) => void) => {
  const a = base(), b = base();
  change(b);
  return diffPlans(planOf(a), planOf(b)).join("\n");
};

describe("diffPlans", () => {
  it("says no difference for equal files", () => {
    expect(diffPlans(planOf(base()), planOf(base()))).toEqual(["No difference: the two files build the same."]);
  });
  it("says a change only in meta says so", () => {
    const out = diff((d) => { d.meta.version = "1.1"; d.meta.label = "Second round"; });
    expect(out).toContain("Only the file's own details changed");
    expect(out).toContain("nothing it builds is different");
    expect(out.split("\n")).toHaveLength(1);
  });
  it("names added and removed Workspaces", () => {
    expect(diff((d) => d.workspaces.push({ slug: "new", name: "Newco", metrics: [{ id: "m", name: "M", shape: "flat" }] }))).toContain("Workspace “Newco” added.");
    expect(diff((d) => { d.workspaces.pop(); d.workspaces[0].offers = []; })).toContain("Workspace “Ops” removed.");
  });
  it("counts people added and removed, and a role change", () => {
    expect(diff((d) => { d.workspaces[0].people.splice(1, 2); })).toContain("2 people removed from Workspace “Fund”: BOB, CY.");
    expect(diff((d) => d.workspaces[0].people.push(person("dee", "member")))).toContain("1 person added to Workspace “Fund”: DEE.");
    expect(diff((d) => { d.workspaces[0].people[1].role = "admin"; })).toContain("BOB in Workspace “Fund” changed from member to admin.");
  });
  it("describes a Metric whose shape changed, added, removed, and numbers changed", () => {
    expect(diff((d) => { d.workspaces[0].metrics[0].shape = "volatile"; })).toContain("Metric “ARR” in Workspace “Fund”: changed from a steady-growth shape to a volatile shape.");
    expect(diff((d) => d.workspaces[0].metrics.push({ id: "x", name: "Extra", shape: "flat" }))).toContain("1 Metric added to Workspace “Fund”: “Extra”.");
    expect(diff((d) => d.workspaces[0].metrics.pop())).toContain("1 Metric removed from Workspace “Fund”: “Churn”.");
    expect(diff((d) => { d.workspaces[0].metrics[0].seed = 8; })).toContain("its made-up numbers changed");
    expect(diff((d) => { d.workspaces[0].metrics[0].unit = "percent"; })).toContain("its unit changed from the default to percent");
  });
  it("describes Dashboards, Decks and Offers", () => {
    expect(diff((d) => d.workspaces[0].dashboards.push({ name: "Second", widgets: [{ metric: "churn" }] }))).toContain("Dashboard “Second” added to Workspace “Fund”.");
    expect(diff((d) => { d.workspaces[0].dashboards[0].widgets = [{ metric: "churn" }]; })).toContain("Dashboard “Main” in Workspace “Fund”: its widgets changed.");
    expect(diff((d) => { d.workspaces[0].decks = []; })).toContain("Deck “Board” removed from Workspace “Fund”.");
    expect(diff((d) => { d.workspaces[0].offers = []; })).toContain("Workspace “Fund” no longer offers arr to ops.");
    expect(diff((d) => d.workspaces[0].offers.push({ metrics: ["churn"], to: ["ops"] }))).toContain("Workspace “Fund” now offers churn to ops.");
    expect(diff((d) => { d.workspaces[1].acceptsOffers = false; d.workspaces[0].offers = []; })).toContain("Workspace “Ops” no longer accepts Offers.");
  });
  it("describes Theme colours and a renamed Workspace", () => {
    expect(diff((d) => { d.themes[0].colors.accent = "#1E5BA8"; })).toContain("The accent colour of Theme “Orion” changed from #B5122B to #1E5BA8.");
    expect(diff((d) => d.themes.push({ name: "Second" }))).toContain("Theme “Second” added.");
    expect(diff((d) => { d.workspaces[1].name = "Operations"; })).toContain("Workspace “Ops”: its name changed from Ops to Operations.");
  });
  it("keeps a long list short", () => {
    const out = diff((d) => { for (const m of d.workspaces[0].metrics) m.shape = "volatile"; for (let i = 0; i < 45; i++) d.workspaces.push({ slug: `w${i}x`, name: `W${i}`, metrics: [{ id: "m", name: "M", shape: "flat" }] }); });
    expect(out).toContain("more changes.");
    expect(out.split("\n").length).toBeLessThanOrEqual(41);
  });
});

describe("plan", () => {
  it("holds no seed, note or tour text, and is stable", () => {
    const d = base();
    d.meta.note = "SECRETNOTE"; d.meta.label = "A label";
    const text = planText(planOf(d));
    expect(text).not.toContain("SECRETNOTE");
    expect(text).not.toMatch(/"seed"/);
    expect(text).toBe(planText(planOf(d)));
    expect(JSON.parse(text).meta).toEqual({ name: "Orion", version: "1.0", label: "A label" });
  });
  it("shrinks to counts instead of passing 64 KB, and still diffs", () => {
    const one = (i: number) => ({
      slug: `big${i}`, name: `Big ${i}`, shares: [],
      metrics: Array.from({ length: 200 }, (_, k) => ({ id: `m${k}`, name: `Metric number ${k} with a long made-up name`, shape: "flat" })),
      people: Array.from({ length: 20 }, (_, k) => ({ ...person(`p${k}`, "member"), email: `p${k}.big${i}@example.invalid`, name: `Person with a long made-up name ${k}` })),
    });
    const many = Array.from({ length: 12 }, (_, i) => one(i));
    const a = base(); a.workspaces = many;
    const b = base(); b.workspaces = many.map((w, i) => (i === 3 ? { ...w, metrics: w.metrics.slice(0, 190) } : w));
    const pa = planOf(a), pb = planOf(b);
    expect(pa.detail).toBe("counts");
    expect(planText(pa).length).toBeLessThanOrEqual(PLAN_BYTES);
    expect(diffPlans(pa, pb).join("\n")).toContain("has 190 Metrics instead of 200");
  });
});

describe("the commands", () => {
  const example = fileURLToPath(new URL("../../../docs/guides/examples/showcases/fund", import.meta.url));
  const folder = (doc: Doc) => { const dir = mkdtempSync(join(tmpdir(), "plan-")); writeFileSync(join(dir, "showcase.json"), JSON.stringify(doc)); return dir; };
  it("explain --json prints the plan", () => {
    const r = run(["explain", example, "--json"]);
    expect(r.code).toBe(0);
    expect(JSON.parse(r.out[0]!).format).toBe("ziffr.showcase.plan/1");
    expect(r.out[0]!.length).toBeLessThanOrEqual(PLAN_BYTES);
  });
  it("diff compares two folders offline", () => {
    expect(run(["diff", example, example]).out).toEqual(["No difference: the two files build the same."]);
    const b = base();
    const r = run(["diff", folder(base()), folder({ ...b, workspaces: [{ ...b.workspaces[0], offers: [] }] })]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("Workspace “Ops” removed.");
  });
  it("diff refuses a folder with mistakes or none", () => {
    expect(run(["diff", example, tmpdir()]).code).toBe(2);
    const r = run(["diff", example, folder({ format: "nope" })]);
    expect(r.code).toBe(1);
    expect(r.out[0]).toContain("has mistakes");
    expect(run(["diff", example]).code).toBe(2);
  });
});
