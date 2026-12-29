// The ready-made automations (docs/automations) are what a partner builds a Starter Kit from (spec 0005; GLOSSARY:
// Starter Kit, Automation): each, stripped as an export strips it, passes the kit check.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { flowReport } from "../../pack/src/flow-report.js";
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

  it("sends to Ziffr without a flag about it, as shipped, exported and exported by a developer on ziffr.net", () => {
    for (const name of templates) {
      const workflow = JSON.parse(readFileSync(new URL(name, dir), "utf8")) as Workflow;
      const exported = exportAutomation(workflow, "w1");
      for (const flow of [workflow, kitFlow(exported).flow, kitFlow(exported, ["https://app.ziffr.net"]).flow]) {
        const report = flowReport(flow, "a.json");
        expect([name, report.flags.filter((f) => /ziffr\.net|ziffr-address|Ziffr address|signs in to Ziffr/i.test(f.text) || f.node === "Send to Ziffr")]).toEqual([name, []]);
        expect([name, report.sends.filter((a) => /ziffr\.net|ziffr-address/i.test(a))]).toEqual([name, []]);
      }
    }
  });
});
