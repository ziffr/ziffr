// The checks of a Showcase File (GLOSSARY: Showcase File): the neutral example passes, a small file is tiny, and a broken
// one gets every mistake at once, each with a path, a sentence, a fix and, for a slip in a name, "did you mean".
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { checkShowcase, checkShowcaseText } from "./check.js";

const exampleDir = fileURLToPath(new URL("../../../docs/guides/examples/showcases/fund/", import.meta.url));
const example = readFileSync(`${exampleDir}showcase.json`, "utf8");
// The example holds `//` comment lines (the comments rule); plain JSON for the tests that edit it as data.
const plain = example.split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
const png = new Uint8Array(readFileSync(`${exampleDir}logo/fund.png`));
const readFile = (p: string) => (p === "logo/fund.png" ? png : undefined);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const small = (): any => ({ format: "ziffr.showcase/1", organisation: { name: "Tiny" }, workspaces: [{ slug: "tiny", name: "Tiny", metrics: [{ id: "sales", name: "Sales" }] }] });
const paths = (v: unknown, opts = {}) => checkShowcase(v, opts).mistakes.map((m) => m.path);

describe("the neutral example", () => {
  it("passes check, with its logo", () => {
    const r = checkShowcaseText(example, { readFile });
    expect(r.mistakes).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.expanded?.workspaces).toHaveLength(6);
  });
  it("tells the story: one in decline, one recovering", () => {
    const traits = JSON.parse(plain).workspaces.slice(1).flatMap((w: { forEach: { in: unknown[] } }) => w.forEach.in).map((c: { trend: string }) => c.trend);
    expect(traits).toContain("declining");
    expect(traits).toContain("recovering");
  });
  it("uses Catalog keys that exist, and declares the rest", () => {
    const m = checkShowcaseText(example, { readFile }).expanded!.workspaces[1].metrics;
    expect(m.filter((x) => x.key).map((x) => `${x.pack}:${x.key}`)).toEqual(expect.arrayContaining(["ziffr/saas-metrics:nrr", "ziffr/finance:gross-margin", "ziffr/people:headcount"]));
    expect(m.filter((x) => !x.key).map((x) => x.id)).toEqual(expect.arrayContaining(["grr", "ltv-cac", "burn-multiple", "rule-of-40"]));
  });
  it("says 40 companies with the same template, and stops at the limit", () => {
    const f = JSON.parse(plain);
    const one = f.workspaces[1].forEach.in[0];
    f.workspaces[1].forEach.in = Array.from({ length: 40 }, (_, i) => ({ ...one, ...(i === 0 ? {} : { slug: `co-${i}`, name: `Co ${i}` }) }));
    expect(checkShowcase(f, { readFile }).mistakes).toEqual([]);
    expect(paths(f, { readFile, workspaceLimit: 10 })).toContain("workspaces");
  });
});

describe("a small file", () => {
  it("is tiny and valid", () => {
    expect(checkShowcase(small()).mistakes).toEqual([]);
  });
  it("needs the Organisation, Workspaces and Metrics", () => {
    expect(paths({ format: "ziffr.showcase/1" })).toEqual(expect.arrayContaining(["organisation", "workspaces"]));
    const noMetrics = small();
    noMetrics.workspaces[0].metrics = [];
    expect(paths(noMetrics)).toContain("workspaces[0].metrics");
  });
});

describe("a broken file", () => {
  const broken = () => ({
    format: "ziffr.showcase/1",
    organisation: { name: "Broken" },
    themes: [{ name: "Look", logo: "logo/missing.png" }],
    workspaces: [
      { slug: "a", name: "A", metrics: [{ id: "x", name: "X", shape: "steady-grwth" }], bogus: true },
      {
        slug: "b-co",
        name: "B",
        people: [{ id: "p", name: "P", email: "p@real.com", role: "boss" }],
        groups: [{ name: "G", members: ["q"] }],
        metrics: [{ id: "m", key: "nrr", pack: "ziffr/finance", unit: "percent" }, { id: "m", name: "Dup", values: [1], level: 3 }, { id: "z", pack: "ziffr/saas-metrics" }],
        dashboards: [{ name: "D", template: "nope", widgets: [{ metric: "m" }] }, { name: "E", widgets: [{ metric: "mm" }] }],
        offers: [{ metrics: ["m"], to: ["b-co", "a", "c"] }],
        timeZone: "Mars/Base",
        theme: "Loook",
        connectors: [{ kind: "slack", token: "abc" }, { kind: "fax" }],
      },
    ],
  });
  it("gets every mistake at once, with paths", () => {
    const r = checkShowcase(broken(), { readFile });
    const p = r.mistakes.map((m) => m.path);
    for (const want of [
      "workspaces[0].bogus",
      "workspaces[0].metrics[0].shape",
      "workspaces[1].people[0].email",
      "workspaces[1].people[0].role",
      "workspaces[1].timeZone",
      "workspaces[1].connectors[1].kind",
      "themes[0].logo",
    ]) expect(p).toContain(want);
    expect(r.ok).toBe(false);
    expect(r.mistakes.length).toBeGreaterThan(12);
    for (const m of r.mistakes) {
      expect(m.message.length).toBeGreaterThan(10);
      expect(m.fix.length).toBeGreaterThan(3);
    }
  });
  it("suggests the name that was meant", () => {
    const m = checkShowcase(broken()).mistakes;
    const shape = m.find((x) => x.path === "workspaces[0].metrics[0].shape");
    expect(shape?.didYouMean).toBe("steady-growth");
    expect(shape?.allowed).toContain("seasonal");
    expect(m.find((x) => x.path === "workspaces[1].connectors[1].kind")?.allowed).toEqual(["email", "slack", "teams", "spreadsheet-link", "crm-feed"]);
  });
  it("names the line in the text form", () => {
    const text = JSON.stringify(broken(), null, 2);
    const shape = checkShowcaseText(text, { readFile }).mistakes.find((m) => m.path === "workspaces[0].metrics[0].shape")!;
    expect(text.split("\n")[shape.line! - 1]).toContain("steady-grwth");
  });
  it("says when it is not JSON, with the line", () => {
    const r = checkShowcaseText('{\n  "format": ,\n}');
    expect(r.mistakes[0].line).toBe(2);
    expect(r.mistakes[0].message).toContain("JSON");
  });
});

describe("rules for a file that is untrusted input", () => {
  const withTheme = (t: object) => ({ ...small(), themes: [t] });
  it("accepts only .invalid addresses", () => {
    const f = small();
    f.workspaces[0].people = [{ id: "a", name: "A", email: "a@example.com", role: "owner" }];
    expect(paths(f)).toContain("workspaces[0].people[0].email");
  });
  it("holds a logo to PNG or JPEG and 150 KB", () => {
    const f = withTheme({ name: "T", logo: "logo/a.png" });
    expect(paths(f, { readFile: () => new Uint8Array(150_001).fill(0x89) })).toContain("themes[0].logo");
    expect(paths(f, { readFile: () => new TextEncoder().encode("<svg></svg>") })).toContain("themes[0].logo");
    expect(paths(f, { readFile: () => png })).toEqual([]);
    expect(paths(withTheme({ name: "T", logo: "logo/a.svg" }))).toContain("themes[0].logo");
    expect(paths(withTheme({ name: "T", logo: "../a.png" }))).toContain("themes[0].logo");
  });
  it("refuses anything shaped like a secret", () => {
    for (const bad of ["xoxb-1234567890-abcdefgh", "https://hooks.slack.com/services/T000/B000/XXXX", "ghp_abcdefghijklmnopqrstuvwxyz0123456789", "Bearer abcdefghijklmnop1234", "abcdefghijklmnopqrstuvwxyzabcdefghijklmnop"]) {
      const f = small();
      f.workspaces[0].connectors = [{ kind: "slack", note: bad }];
      expect(paths(f), bad).toContain("workspaces[0].connectors[0].note");
    }
  });
  it("bounds counts, sizes and numbers", () => {
    const f = small();
    f.workspaces[0].metrics = [{ id: "a", name: "A", values: Array(121).fill(1) }];
    expect(paths(f)).toContain("workspaces[0].metrics[0].values");
    expect(checkShowcaseText(" ".repeat(1_000_001)).ok).toBe(false);
    const long = small();
    long.workspaces[0].metrics[0].formula = "x".repeat(401);
    expect(paths(long)).toContain("workspaces[0].metrics[0].formula");
  });
  it("is declarative: a field that could hold code is not in the format", () => {
    const f = small();
    f.workspaces[0].script = "alert(1)";
    expect(paths(f)).toContain("workspaces[0].script");
  });
  it("tells a loop's mistakes where the template says them", () => {
    const f = JSON.parse(plain);
    f.workspaces[1].workspace.metrics[0].shape = "swirly";
    const m = checkShowcase(f, { readFile }).mistakes;
    expect(m.map((x) => x.path)).toContain("workspaces[1].workspace.metrics[0].shape");
  });
});

describe("a Derived formula", () => {
  const withFormula = (formula: string) => {
    const f = small();
    f.workspaces[0].metrics.push({ id: "gross-profit", name: "Gross profit" }, { id: "margin", name: "Margin", formula });
    return f;
  };
  it("passes when it names Metric ids of its Workspace", () => {
    expect(paths(withFormula("{sales} - {gross-profit}"))).toEqual([]);
  });
  it("is refused when it names a Metric by its name, with the id to write", () => {
    const r = checkShowcase(withFormula("{Gross profit} / {sales}"));
    expect(r.mistakes.map((m) => m.path)).toEqual(["workspaces[0].metrics[2].formula"]);
    expect(r.mistakes[0].message).toContain("Gross profit");
    expect(r.mistakes[0].didYouMean).toBe("gross-profit");
  });
  it("is refused for a slip in an id, and for each unknown name once", () => {
    const r = checkShowcase(withFormula("{gross-proffit} + {gross-proffit} + {nothing-like-it}"));
    expect(r.mistakes).toHaveLength(2);
    expect(r.mistakes[0].didYouMean).toBe("gross-profit");
  });
});
