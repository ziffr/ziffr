import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FLOW_NAME_MAX, flowName, flowTags, withoutFlowSuffix, SHIPPED_FLOW_NAMES } from "./flow-name.js";

const folder = new URL("../../../docs/automations/", import.meta.url);
const BASE = "Google Sheets to Ziffr (values)";

describe("the name of a downloaded workflow", () => {
  it("says the Metric and the Workspace", () => {
    expect(flowName(BASE, { metrics: ["Revenue"], workspace: "Acme" })).toBe(`${BASE} · Revenue · Acme`);
    expect(flowName(BASE, { metrics: ["Revenue", "Costs", "Staff"], workspace: "Acme" })).toBe(`${BASE} · Revenue +2 more · Acme`);
    expect(flowName("Ziffr to Todoist", { workspace: "Acme" })).toBe("Ziffr to Todoist · Acme");
  });
  it("takes names as text from a stranger: no control characters, no separator of its own", () => {
    expect(flowName(BASE, { metrics: ["a\u0000\n\u202eb · c"], workspace: "W" })).toBe(`${BASE} · a b - c · W`);
  });
  it("fits n8n's limit by cutting the Metric and Workspace, never the template name", () => {
    const long = flowName(BASE, { metrics: ["m".repeat(200), "x"], workspace: "w".repeat(200) });
    expect(long.length).toBeLessThanOrEqual(FLOW_NAME_MAX);
    expect(long.startsWith(`${BASE} · mmm`)).toBe(true);
    expect(long).toContain("… +1 more · www");
    expect(flowName(BASE, { metrics: ["Revenue"], workspace: "w".repeat(200) })).toContain(" · Revenue · www");
  });
  it("tags it, each tag within n8n's 24 characters", () => {
    expect(flowTags("Feed", "A very long Workspace name indeed").map((t) => t.name)).toEqual(["Ziffr", "A very long Workspace n…", "Feed"]);
    expect(flowTags("Feed", "x".repeat(99)).every((t) => t.name.length <= 24)).toBe(true);
  });
});

describe("cutting off what Ziffr added, before publishing", () => {
  it("knows every workflow Ziffr ships", () => {
    const shipped = readdirSync(folder).filter((f) => f.endsWith(".json")).map((f) => (JSON.parse(readFileSync(new URL(f, folder), "utf8")) as { name?: string }).name).filter(Boolean);
    for (const name of shipped) expect(SHIPPED_FLOW_NAMES).toContain(name);
    expect(withoutFlowSuffix(`${BASE} · Revenue +2 more · Acme`)).toBe(BASE);
  });
  it("keeps a publisher's own name, unless Ziffr added to it", () => {
    expect(withoutFlowSuffix("Weekly · sales")).toBe("Weekly · sales");
    const note = { parameters: { content: "## Start here\nZiffr filled in its address and your Metric." } };
    expect(withoutFlowSuffix("Weekly sales · Revenue · Acme", { nodes: [note] })).toBe("Weekly sales");
    expect(withoutFlowSuffix("Weekly sales · Revenue · Acme", { workspace: "Acme" })).toBe("Weekly sales");
  });
});

describe("withoutFlowSuffix on a shortened or odd flow", () => {
  it("cuts a Workspace name that was shortened to fit", () => {
    expect(withoutFlowSuffix("Mine · A very long Workspa…", { workspace: "A very long Workspace name" })).toBe("Mine");
    expect(withoutFlowSuffix("Mine · Other…", { workspace: "A very long Workspace name" })).toBe("Mine · Other…");
  });
  it("does not throw on a note that is no text", () => {
    expect(withoutFlowSuffix("Mine · x", { nodes: [{ parameters: { content: { toString: 1 } } }] })).toBe("Mine · x");
  });
});
