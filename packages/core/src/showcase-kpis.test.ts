// The KPI suggestions file (GLOSSARY: Showcase Key): counts too small to serve never leave the reader.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readKpiFile } from "./showcase-kpis";

describe("readKpiFile", () => {
  it("serves a count below three as 0, also for seeded entries", () => {
    const dir = mkdtempSync(join(tmpdir(), "kpi-"));
    const path = join(dir, "kpis.json");
    const entry = { industry: "retail", useType: "project", name: "fakekpi", function: "", unit: "%", formula: "", calculated: false, goodDirection: "up", source: "seed", agreed: 1, accepted: 2, changed: 3 };
    writeFileSync(path, JSON.stringify({ version: 1, entries: [entry] }));
    try {
      expect(readKpiFile(path, { industry: "retail", useType: "project" })).toMatchObject([{ agreed: 0, accepted: 0, changed: 3 }]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
