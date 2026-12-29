// The file of "Connect your Excel workbook" and "Connect your Google Sheet" (spec 0145; GLOSSARY: Automation Template):
// which links are taken, which sign-in they need, and what the box that reads the tab "Ziffr" makes of it.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { beginnerFile, SIGN_IN, SIGN_IN_BOX, sheetLocation, type SheetTool } from "./sheet-connect-file";
import { TAB_READER_CODE } from "./sheet-connect-figures";

const template = (tool: SheetTool) => readFileSync(new URL(`../../../docs/automations/${tool === "excel" ? "excel" : "google-sheets"}-feed.json`, import.meta.url), "utf8");
const LINKS = { excel: "https://contoso.sharepoint.com/:x:/s/finance/abc", google: "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit" };

describe("the link", () => {
  it("takes a Teams or SharePoint link with the sign-in that reads sites, a OneDrive one with the Excel sign-in", () => {
    const share = sheetLocation("excel", LINKS.excel);
    expect(share).toEqual({ location: `u!${Buffer.from(LINKS.excel).toString("base64url")}`, signIn: "sharepoint" });
    expect(sheetLocation("excel", `https://teams.microsoft.com/l/file/1?objectUrl=${encodeURIComponent(LINKS.excel)}`)).toEqual(share);
    expect(sheetLocation("excel", "https://1drv.ms/x/s!abc").signIn).toBe("excel");
  });
  it("refuses everything else", () => {
    for (const bad of ["", "http://contoso.sharepoint.com/x", "https://evil.example/x", "https://sharepoint.com.evil.example/x", "https://a@contoso.sharepoint.com/x", "https://teams.microsoft.com/l/file/1", 5]) expect(() => sheetLocation("excel", bad)).toThrow();
    for (const bad of ["https://evil.example/spreadsheets/d/x", "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789"]) expect(() => sheetLocation("google", bad)).toThrow();
  });
});

describe("the file", () => {
  for (const tool of ["excel", "google"] as const) {
    it(`${tool}: one box signs in, reads the tab Ziffr and every connection joins boxes that exist`, () => {
      const where = sheetLocation(tool, LINKS[tool]);
      const file = JSON.parse(beginnerFile(template(tool), tool, where)) as { nodes: { name: string; type: string; parameters: { url?: string; jsCode?: string }; credentials?: Record<string, unknown> }[]; connections: Record<string, { main: { node: string }[][] }> };
      const names = file.nodes.map((n) => n.name);
      const boxes = file.nodes.filter((n) => n.credentials && Object.keys(n.credentials)[0].endsWith("OAuth2Api"));
      expect(boxes.map((n) => [n.name, Object.keys(n.credentials!)[0]])).toEqual([[SIGN_IN_BOX[tool], SIGN_IN[where.signIn].credential]]);
      expect(boxes[0].parameters.url).toContain("Ziffr");
      expect(file.nodes.find((n) => n.name === "Figures")!.parameters.jsCode).toBe(TAB_READER_CODE);
      for (const [from, { main }] of Object.entries(file.connections)) for (const to of [from, ...main.flat().map((t) => t.node)]) expect(names).toContain(to);
      expect(JSON.stringify(file)).toContain(where.location);
    });
  }
});

const METRICS = [{ slug: "revenue", name: "Revenue", period: "month" }, { slug: "open-orders", name: "Open orders", period: "quarter" }];
const run = (given: unknown) => {
  const $ = () => ({ first: () => ({ json: { metrics: { items: METRICS } } }) });
  return (new Function("$input", "$", TAB_READER_CODE)({ first: () => ({ json: given }) }, $) as [{ json: { rows: unknown[]; skipped: { metric: string }[]; none: string } }])[0].json;
};

describe("the tab Ziffr", () => {
  it("reads columns Name, Period, Value from Excel and reports a name Ziffr does not know", () => {
    const out = run({
      rowIndex: 0,
      values: [["Name", "Period", "Value"], ["revenue ", 46357, 52300], ["Open  Orders", "Dec 2026", "1,200"], ["Margin", "Dec 2026", 5], ["Revenue", "Jan 2027", ""]],
      numberFormat: [["General", "General", "General"], ["General", "mmm yy", "#,##0"]],
    });
    expect(out.rows).toEqual([{ row: 2, metric: "revenue", value: 52300, period: "2026-12-01" }, { row: 3, metric: "open-orders", value: "1200", period: "2026-10-01" }]);
    expect(out.skipped.map((s) => s.metric)).toEqual(["Margin"]);
    expect(out.none).toContain("Margin");
  });
  it("reads names down and months across from Google", () => {
    const text = (s: string) => ({ effectiveValue: { stringValue: s } });
    const number = (n: number, type?: string) => ({ effectiveValue: { numberValue: n }, effectiveFormat: type ? { numberFormat: { type } } : {} });
    const out = run({ sheets: [{ data: [{ rowData: [{ values: [{}, number(46327, "DATE"), text("Dec 2026")] }, { values: [text("Revenue"), number(0.5, "PERCENT"), number(7)] }] }] }] });
    expect(out.rows).toEqual([{ row: 2, metric: "revenue", value: 50, period: "2026-11-01" }, { row: 2, metric: "revenue", value: 7, period: "2026-12-01" }]);
  });
  it("says what the tab needs", () => {
    expect(() => run({ values: [["foo", "bar"]] })).toThrow(/needs the columns/);
  });
});
