// The guide "Add a role to a Pack file" (spec 0073, #1431; GLOSSARY: Pack, Position, Repeat, Pack Draft) and its example
// files: every example passes the Pack checks, the guide shows exactly those files, each usual mistake gets the message
// the guide quotes, and uploading the next step lists what the guide says. So neither the guide nor the files can rot.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkPack } from "./pack";
import { comparePackTexts } from "./pack-draft-upload";
import { repoFile } from "./test/repo-file";

const read = (path: string) => readFileSync(repoFile(path), "utf8");
const guide = read("docs/guides/add-a-role.md");
const EXAMPLES = "docs/guides/examples";
const files = (readdirSync(repoFile(EXAMPLES), { recursive: true }) as string[]).filter((f) => f.endsWith(".pack.json")).sort();
const example = (name: string) => read(`${EXAMPLES}/add-a-role/${name}.pack.json`);
const before = example("1-before"), approver = example("2-approver"), shops = example("3-shops");

/** The problems of a text, each as the guide quotes it: its place and its words. */
const problems = (text: string) => {
  const res = checkPack(text);
  return res.ok ? [] : res.problems.map((p) => `${p.path} ${p.message}`.trim());
};
/** The finished example with one thing wrong. */
const wrong = (from: string, to: string) => {
  expect(shops, from).toContain(from);
  return shops.replace(from, to);
};
const DASHBOARD = {
  key: "board",
  template: { format: "ziffr.dashboard-template/1", name: "Shops", slots: [{ label: "Takings", suggests: "takings" }], widgets: [{ view: "number", slots: [0], x: 0, y: 0, w: 3, h: 4, settings: {} }] },
};
const withDashboard = (fields: object = {}) => {
  const p = JSON.parse(shops);
  p.contents.dashboards = [{ ...DASHBOARD, ...fields }];
  return JSON.stringify(p);
};

/** Each row of "Usual mistakes": the file with the mistake, and the words the guide quotes for it. */
const MISTAKES: [string, () => string, string][] = [
  ["by in a /1 template", () => wrong("ziffr.workflow-template/2", "ziffr.workflow-template/1"), "contents.workflows[0].template.steps[0].by is not a field here"],
  ["positions in a /1 Pack", () => wrong("ziffr.pack/3", "ziffr.pack/1"), "positions is not a field here"],
  ["a question in a /2 Pack", () => wrong("ziffr.pack/3", "ziffr.pack/2"), "positions[0].question is not a field here"],
  ["a key typed differently", () => wrong('"by": ["area-lead"]', '"by": ["area-leed"]'), "contents.workflows[0].template.steps[0].by[0] names “area-leed”, which is not a Position of this Starter Kit."],
  ["approvers and by", () => wrong('"approvers": 1', '"approvers": 2'), "contents.workflows[0].template.steps[0].by names 1 Position where “approvers” is 2: name one for each Approver, or none."],
  ["several people", () => wrong('"name": "Area lead", "people": "one"', '"name": "Area lead", "people": "several"'), "contents.workflows[0].template.steps[0].by[0] names “area-lead”, a Position for several people, where one person is needed."],
  ["a Repeat's Position", () => wrong('"by": ["area-lead"]', '"by": ["shop-manager"]'), "contents.workflows[0].template.steps[0].by[0] names “shop-manager”, a Position of the Repeat “shop”: outside that Repeat it means everyone in all its lines, and one person is needed here."],
  ["per without a Repeat", () => wrong('"people": "one", "per": "shop"', '"people": "one", "per": "shops"'), "positions[1].per names “shops”, which is not a Repeat of this Starter Kit."],
  ["people left out", () => wrong('"people": "one", "question"', '"question"'), "positions[0] needs the field “people”."],
  ["a trailing comma", () => wrong('have?" }', 'have?", }'), "Expected a field name in double quotes."],
  ["a dashboard outside the Repeat", () => withDashboard(), "contents.dashboards[0].template.slots[0].suggests names “takings”, made once per “shop”: a dashboard outside that Repeat takes it only in a Slot with “multiple”: true."],
];

describe("the example Pack files in the docs", () => {
  it("finds them", () => expect(files.length).toBeGreaterThanOrEqual(3));

  it.each(files)("%s passes the Pack checks", (file) => {
    expect(problems(read(`${EXAMPLES}/${file}`))).toEqual([]);
  });
});

describe("the guide “Add a role to a Pack file”", () => {
  it("shows the example files as they are", () => {
    const shown = guide.split("```json\n").slice(1).map((x) => x.split("```")[0]);
    expect(shown).toEqual([before, approver, shops]);
  });

  it.each(MISTAKES)("quotes what Ziffr says about %s", (_name, text, said) => {
    expect(problems(text()).some((p) => p.startsWith(said)), problems(text()).join("\n")).toBe(true);
    expect(guide).toContain(`\`${said}\``);
  });

  it("is right that a Workflow per shop and a dashboard per shop pass", () => {
    expect(problems(wrong('"key": "weekly",', '"key": "weekly", "per": "shop",').replace('"by": ["area-lead"]', '"by": ["shop-manager"]'))).toEqual([]);
    expect(problems(withDashboard({ per: "shop" }))).toEqual([]);
  });

  it("is right that the checks pass a /3 file that names an older Ziffr", () => {
    expect(problems(wrong(">=0.21", ">=0.20"))).toEqual([]);
  });

  it("lists what uploading each step adds and changes", () => {
    const listed = (from: string, to: string) => comparePackTexts(from, to).changes.map((c) => `${c.change} ${c.part}: ${c.name}`).sort();
    expect(listed(before, approver)).toEqual(["added Position: Area lead", "changed About the Starter Kit: Version", "changed Workflow Template: Weekly takings"]);
    expect(listed(approver, shops)).toEqual([
      "added Position: Shop manager", "added Repeat: Shop", "changed About the Starter Kit: File format", "changed About the Starter Kit: Summary",
      "changed About the Starter Kit: Version", "changed About the Starter Kit: Ziffr version it needs", "changed Metric: Takings", "changed Position: Area lead",
    ]);
  });
});
