// An exported automation as a Starter Kit's flow (spec 0142, ticket #3823): it passes the kit check, and nothing of the
// stack it was built on travels with it.
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkKit } from "../../pack/src/kit-check.js";
import { exportAutomation, kitFlow, type Workflow } from "./automation.js";
import { exportToKit } from "./automations.js";
import type { Context } from "./context.js";

const pack = JSON.stringify({
  format: "ziffr.pack/1", id: "acme/figures", name: "Figures", version: "1.0.0", summary: "Monthly figures.", author: { name: "Acme Partners" }, license: "MIT",
  contents: { metrics: [{ key: "revenue", metric: { format: "ziffr.metric/1", name: "Revenue", period: "month", aggregation: "sum", polarity: "higher" } }] },
});
const built: Workflow = {
  name: "Figures",
  connections: {},
  settings: { executionOrder: "v1", errorWorkflow: "abc" },
  nodes: [
    { id: "s", name: "Settings", type: "n8n-nodes-base.set", parameters: { assignments: { assignments: [{ name: "ziffrUrl", value: "http://localhost:3000" }, { name: "apiKey", value: "hunter2hunter2" }, { name: "days", value: 14 }] } } },
    { id: "g", name: "Sheet", type: "n8n-nodes-base.googleSheets", parameters: { documentId: { __rl: true, mode: "list", value: "1AbCdEfSheetId", cachedResultName: "Contoso payroll", cachedResultUrl: "https://docs.google.com/spreadsheets/d/1AbCdEfSheetId" } }, credentials: { googleSheetsOAuth2Api: { id: "c1", name: "Contoso Google" } } },
  ],
};

describe("a kit's flow", () => {
  it("passes the kit check and carries nothing of the builder's stack", () => {
    const exported = exportAutomation(built, "w1");
    expect(checkKit({ "pack.json": pack, "flows/figures.json": JSON.stringify(exported) }).ok).toBe(false);
    const { flow, toFill, logins } = kitFlow(exported);
    const text = JSON.stringify(flow);
    for (const gone of ["localhost", "hunter2", "Contoso", "1AbCdEfSheetId", "credentials", "errorWorkflow"]) expect(text).not.toContain(gone);
    expect(text).toContain('"value":14');
    expect(toFill.map((t) => t.field)).toEqual(["ziffrUrl", "apiKey", "documentId"]);
    expect(logins).toEqual([{ node: "Sheet", type: "googleSheetsOAuth2Api" }]);
    expect(checkKit({ "pack.json": pack, "flows/figures.json": text })).toMatchObject({ ok: true });
  });

  it("is written into the kit's folder, from an export only and inside the work folder", () => {
    const folder = mkdtempSync(join(tmpdir(), "kit-"));
    const ctx = { settings: { folder } } as Context;
    writeFileSync(join(folder, "figures.json"), JSON.stringify(exportAutomation(built, "w1")));
    writeFileSync(join(folder, "plain.json"), JSON.stringify(built));
    exportToKit(ctx, "figures.json", "kits/figures");
    const written = join(folder, "kits/figures/flows/figures.json");
    expect(existsSync(written)).toBe(true);
    expect(readFileSync(written, "utf8")).not.toContain("Contoso");
    expect(() => exportToKit(ctx, "plain.json", "kits/figures")).toThrow(/not an export/);
    expect(() => exportToKit(ctx, "figures.json", "../out")).toThrow(/inside/);
  });
});
