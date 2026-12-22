// Where used (spec 0120), read from the source: the whole-Organisation read has one caller, the function that cuts it.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const importers = (module: string): string[] => {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue;
      const path = `${dir}/${e.name}`;
      if (e.isDirectory()) walk(path);
      else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) && new RegExp(`["'/]${module}["']`).test(readFileSync(path, "utf8"))) out.push(e.name);
    }
  };
  const root = `${__dirname}/../../..`;
  for (const dir of [__dirname, `${root}/apps/web/src`, `${root}/ee`, `${root}/packages/mcp/src`, `${root}/packages/sdk/src`]) {
    try { walk(dir); } catch { /* not in this checkout */ }
  }
  return out.sort();
};

describe("gatherFlow", () => {
  it("is imported by metricFlow alone", () => {
    expect(importers("metric-flow-gather")).toEqual(["metric-flow.ts"]);
  });
  it("is not re-exported by it", () => {
    expect(readFileSync(`${__dirname}/metric-flow.ts`, "utf8")).not.toMatch(/export[^\n]*(gatherFlow|Gathered)/);
  });
});
