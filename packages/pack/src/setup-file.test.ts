// The Set-up File format (spec 0135; GLOSSARY: Set-up File): the published schema, and each kind of mistake named with
// its path.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseSetupFile, SETUP_LIMITS, SETUP_SCHEMA } from "./setup-file.js";

const paths = (file: unknown) => {
  const res = parseSetupFile(typeof file === "string" ? file : JSON.stringify(file));
  return res.ok ? [] : res.problems.map((p) => p.path);
};
const f = (rest: object) => ({ format: "ziffr.setup/1", ...rest });
const maria = { key: "maria", name: "Maria", email: "maria@example.com", as: "member" };

describe("ziffr.setup/1", () => {
  it("docs/reference/setup.schema.json is the one the checks run", () => {
    const path = fileURLToPath(new URL("../../../docs/reference/setup.schema.json", import.meta.url));
    if (process.env.UPDATE_SCHEMA) writeFileSync(path, `${JSON.stringify(SETUP_SCHEMA, null, 2)}\n`);
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual(SETUP_SCHEMA);
  });

  it("takes a file with nothing but its format", () => expect(paths(f({}))).toEqual([]));

  it("answers a hostile 1 MiB file at once", () => {
    // Nested long names over as many inner fields as fit: every path would be thousands of characters long.
    const hostile = (name: number) => {
      const inner = Array.from({ length: 80_000 }, (_, i) => `"${i.toString(36)}":1`).join(",");
      return `${`{"${"a".repeat(name)}":`.repeat(20)}{${inner}}${"}".repeat(20)}`;
    };
    const texts = [`{"${"a".repeat(500_000)}":{}}`, hostile(10_000), hostile(200)];
    for (const t of texts) expect(t.length).toBeLessThanOrEqual(SETUP_LIMITS.bytes);
    const started = Date.now();
    for (const t of texts) expect(paths(t).length).toBeGreaterThan(0);
    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it("names each kind of mistake with its path", () => {
    expect(paths("{")).toEqual([""]);
    expect(paths({ format: "ziffr.setup/2" })).toEqual(["format"]);
    expect(paths(f({ plan: 1 }))).toEqual(["plan"]);
    expect(paths(f({ people: [{ ...maria, admin: true }] }))).toEqual(["people[0].admin"]);
    expect(paths(f({ people: [{ ...maria, as: "owner" }] }))).toEqual(["people[0].as"]);
    expect(paths(f({ people: [maria, maria] }))).toEqual(["people[1].key", "people[1].email"]);
    expect(paths(f({ people: [{ ...maria, key: "me", email: "nobody" }] }))).toEqual(["people[0].key", "people[0].email"]);
    expect(paths(f({ groups: [{ name: "A", people: ["ben"] }] }))).toEqual(["groups[0].people[0]"]);
    expect(paths(f({ workspace: { timeZone: "Mars/Base" } }))).toEqual(["workspace.timeZone"]);
    expect(paths(f({ kit: {} }))).toEqual(["kit"]);
    expect(paths(f({ kit: { ref: { included: "a", install: 1 } } }))).toEqual(["kit.ref"]);
    expect(paths(f({ history: [{ metric: "a", period: "2026-02-30", value: 1 }] }))).toEqual(["history[0].period"]);
    expect(paths(f({ existing: [{ metric: "a" }] }))).toEqual(["existing[0]"]);
    expect(paths(f({ shares: [{ with: "maria", as: "viewer" }], people: [maria] }))).toEqual(["shares[0]"]);
    expect(paths(f({ alerts: [{ metric: "a", condition: { kind: "below" } }] }))).toEqual(["alerts[0].condition.value"]);
  });

  it("takes workflows, dashboards and a covered brief, and names each mistake in them", () => {
    const kit = { file: { contents: { metrics: [{ key: "revenue" }] } } };
    const brief = { sentences: ["Revenue is approved.", "I hold the meeting.", "Costs come from our system."], coverage: [{ ref: "S1", results: ["kit.contents.metrics[0]"] }, { ref: "S2", yours: "Hold the meeting." }, { ref: "S3", gap: "No link to that system." }] };
    expect(paths(f({ kit, brief, workflows: [{ workflow: "approved", metrics: ["revenue"] }], dashboards: [{ template: "Site overview", fills: [["visits"]], theme: "Company" }] }))).toEqual([]);
    expect(paths(f({ workflows: [{ workflow: "a", metrics: ["revenue"] }] }))).toEqual(["workflows"]);
    expect(paths(f({ kit, workflows: [{ workflow: "a", metrics: ["revenue"] }, { workflow: "a", metrics: ["revenue"] }] }))).toEqual(["workflows[1].workflow", "workflows[1].metrics[0]"]);
    expect(paths(f({ kit, workflows: [{ workflow: "a", metrics: [] }] }))).toEqual(["workflows[0].metrics"]);
    expect(paths(f({ dashboards: [{ template: "x" }] }))).toEqual(["dashboards[0]"]);
    expect(paths(f({ brief: { sentences: ["a", "b"], coverage: [{ ref: "S1", yours: "x" }] } }))).toEqual(["brief.sentences[1]"]);
    expect(paths(f({ brief: { sentences: ["a"], coverage: [{ ref: "S1", yours: "x" }, { ref: "S1", gap: "y" }, { ref: "S2", gap: "y" }] } }))).toEqual(["brief.coverage[1].ref", "brief.coverage[2].ref"]);
    expect(paths(f({ brief: { sentences: ["a"], coverage: [{ ref: "S1", yours: "x", gap: "y" }] } }))).toEqual(["brief.coverage[0]"]);
    for (const place of ["kit.contents.metrics[1]", "constructor", "kit.__proto__", "brief.sentences[0]", "history[0]"]) {
      expect(paths(f({ kit, brief: { sentences: ["a"], coverage: [{ ref: "S1", results: [place] }] } })).length, place).toBe(1);
    }
  });

  it("keeps a key such as __proto__ as data, and refuses it", () => {
    expect(paths('{"format":"ziffr.setup/1","__proto__":{"a":1}}')).toEqual(["__proto__"]);
    expect(paths('{"format":"ziffr.setup/1","people":[{"key":"constructor","name":"C","email":"c@example.com","as":"contact"}],"groups":[{"name":"g","people":["toString"]}]}')).toEqual(["groups[0].people[0]"]);
  });

  it("refuses a file over 1 MiB", () => expect(paths(`{"format":"ziffr.setup/1","x":"${"a".repeat(SETUP_LIMITS.bytes)}"}`)).toEqual([""]));
});
