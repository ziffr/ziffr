import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { beginnerFile, sheetLocation, SIGN_IN_BOX, type SheetTool } from "./sheet-connect-file";

const template = (tool: SheetTool) => readFileSync(new URL(`../../../docs/automations/${tool === "google" ? "google-sheets" : "excel"}-feed.json`, import.meta.url), "utf8");
type Node = { name: string; type: string; parameters: Record<string, unknown>; credentials?: unknown };
type File = { nodes: Node[]; connections: Record<string, { main: { node: string }[][] }> };

describe("the link to the spreadsheet", () => {
  it("takes Google Sheets and Microsoft links and nothing else", () => {
    expect(sheetLocation("google", "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit#gid=0")).toBe("1AbCdEfGhIjKlMnOpQrStUvWxYz");
    expect(sheetLocation("excel", "https://1drv.ms/x/s!abc")).toMatch(/^u![A-Za-z0-9_-]+$/);
    expect(sheetLocation("excel", " https://contoso.sharepoint.com/:x:/s/a/b?e=1 ")).toMatch(/^u!/);
    for (const [tool, bad] of [["google", "https://evil.example/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz"], ["excel", "http://1drv.ms/x"], ["excel", "https://sharepoint.com.evil.example/x"], ["excel", "https://user@1drv.ms/x"], ["excel", 5]] as const)
      expect(() => sheetLocation(tool, bad)).toThrow();
  });
});

describe("the downloaded workflow", () => {
  it.each(["google", "excel"] as const)("has one box to sign in to and every arrow ends in a box (%s)", (tool) => {
    const file = JSON.parse(beginnerFile(template(tool), tool, "LOCATION123456")) as File;
    const names = file.nodes.map((n) => n.name);
    expect(names).toContain(SIGN_IN_BOX[tool]);
    expect(file.nodes.filter((n) => JSON.stringify(n).includes("OAuth2Api")).map((n) => n.name)).toEqual([SIGN_IN_BOX[tool]]);
    for (const [from, to] of Object.entries(file.connections)) {
      expect(names).toContain(from);
      for (const c of to.main.flat()) expect(names).toContain(c.node);
    }
    expect(JSON.stringify(file)).toContain("LOCATION123456");
    expect(JSON.stringify(file)).not.toContain("Read the cells");
  });
});
