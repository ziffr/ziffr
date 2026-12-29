// The ready-made automations (docs/automations) are what a partner builds a Starter Kit from (spec 0005; GLOSSARY:
// Starter Kit, Automation): each, stripped as an export strips it, passes the kit check.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkKit } from "../../pack/src/kit-check.js";
import { exportAutomation, kitFlow, type Workflow } from "./automation.js";

const dir = new URL("../../../docs/automations/", import.meta.url);
const templates = readdirSync(dir).filter((n) => /(?:-feed|-from-ziffr|-to-ziffr)\.json$/.test(n));

describe("a ready-made automation as a kit's flow", () => {
  const problems = templates.map((name) => {
    const workflow = JSON.parse(readFileSync(new URL(name, dir), "utf8")) as Workflow;
    const { flow } = kitFlow(exportAutomation(workflow, "w1"));
    const checked = checkKit({ "flows/a.json": JSON.stringify(flow, null, 2) });
    return { name, found: checked.ok ? [] : checked.problems.filter((p) => p.file === "flows/a.json") };
  });

  it("passes the kit check", () => {
    expect(templates.length).toBeGreaterThan(20);
    expect(problems.filter((p) => p.found.length)).toEqual([]);
  });
});
