import { describe, expect, it } from "vitest";
import { fetchCadence, fetchTarget, fillSpreadsheetWorkflow, FOLDER_PLACES, nextYearlyLooks, type FolderPlace } from "./spreadsheet-workflow";
import type { YearStart } from "./periods";
import type { Period } from "./types";

const token = (link: string) => `u!${Buffer.from(link).toString("base64url")}`;
const ID = "1AbCdEfGhIjKlMnOpQ";
const DRIVE = `https://drive.google.com/drive/folders/${ID}`;

describe("the pasted link", () => {
  it("of a folder becomes Google's folder id or Microsoft's share token", () => {
    expect(fetchTarget("google-drive", ` ${DRIVE}?usp=sharing `)).toEqual({ kind: "folder", id: ID });
    expect(fetchTarget("google-drive", `https://drive.google.com/drive/u/1/folders/${ID}`)).toEqual({ kind: "folder", id: ID });
    for (const link of ["https://1drv.ms/f/s!abc", "https://contoso-my.sharepoint.com/:f:/g/personal/x/abc", "https://onedrive.live.com/?id=abc"]) expect(fetchTarget("onedrive", link)).toEqual({ kind: "folder", id: token(link) });
    const site = "https://contoso.sharepoint.com/:f:/s/team/abc";
    expect(fetchTarget("sharepoint", site)).toEqual({ kind: "folder", id: token(site) });
  });

  it("of one file is taken as that file", () => {
    for (const link of [`https://drive.google.com/file/d/${ID}/view?usp=sharing`, `https://docs.google.com/spreadsheets/d/${ID}/edit#gid=0`, `https://docs.google.com/spreadsheets/u/0/d/${ID}`]) {
      expect(fetchTarget("google-drive", link)).toEqual({ kind: "file", id: ID });
    }
    for (const link of ["https://1drv.ms/x/s!abc", "https://contoso-my.sharepoint.com/:x:/g/personal/x/abc"]) expect(fetchTarget("onedrive", link)).toEqual({ kind: "file", id: token(link) });
    for (const link of ["https://contoso.sharepoint.com/sites/a/Shared%20Documents/opex.xlsx", "https://contoso.sharepoint.com/sites/a/_layouts/15/Doc.aspx?sourcedoc=abc&file=opex.xlsx"]) {
      expect(fetchTarget("sharepoint", link)).toEqual({ kind: "file", id: token(link) });
    }
    const file = "https://contoso.sharepoint.com/sites/a/opex.xlsx";
    expect(fetchTarget("sharepoint", `https://teams.microsoft.com/l/file/1?objectUrl=${encodeURIComponent(file)}`)).toEqual({ kind: "file", id: token(file) });
  });

  it("refuses the address of an open page or of another file, saying to use Copy link", () => {
    const site = "https://contoso.sharepoint.com/sites/a";
    for (const link of [`${site}/_layouts/15/Doc.aspx?sourcedoc=abc`, `${site}/_layouts/15/Doc.aspx?sourcedoc=abc&file=report.docx`, `${site}/Shared%20Documents/Forms/AllItems.aspx`, `${site}/Shared%20Documents/plan.pdf`, "https://onedrive.live.com/edit.aspx?resid=abc", "https://onedrive.live.com/edit?id=abc"]) {
      expect(() => fetchTarget("onedrive", link), link).toThrow("Copy link");
    }
    expect(fetchTarget("sharepoint", `${site}/Shared%20Documents/Q1.2027`).kind).toBe("folder");
  });

  it("refuses anything else", () => {
    for (const link of [undefined, "", "not a link", "http://1drv.ms/f/x", "https://user@1drv.ms/f/x", "https://1drv.ms:8443/x", "https://evil.example/f", "https://sharepoint.com.evil.example/x", `https://1drv.ms/${"a".repeat(900)}`, "={{ $env }}", "https://1drv.ms/w/s!abc", "https://contoso.sharepoint.com/:b:/s/a/x"]) {
      expect(() => fetchTarget("onedrive", link)).toThrow("folder or file");
    }
    expect(() => fetchTarget("sharepoint", "https://1drv.ms/f/x")).toThrow();
    for (const link of [
      "https://drive.google.com/drive/folders/={{1}}",
      `https://evil.example/drive/folders/${ID}`,
      `https://evil.example/file/d/${ID}/view`,
      `https://docs.google.com/document/d/${ID}/edit`,
      `https://docs.google.com/file/d/${ID}`,
      "https://docs.google.com/spreadsheets/d/e/2PACX-abcdefghijk/pubhtml",
      "https://drive.google.com/file/d/={{ $env.X }}/view",
    ]) {
      expect(() => fetchTarget("google-drive", link)).toThrow();
    }
  });
});

describe("the schedule", () => {
  it("follows the quickest period, and is daily when there is none", () => {
    expect(fetchCadence(["year", "month", "week"])).toBe("week");
    expect(fetchCadence(["quarter"])).toBe("quarter");
    expect(fetchCadence([])).toBe("day");
  });
});

type Flow = {
  name: string;
  nodes: { name: string; type: string; credentials?: object; parameters: Record<string, unknown> }[];
  connections: Record<string, { main: { node: string }[][] }>;
};
const fill = (place: FolderPlace, kind: "folder" | "file", period: Period = "month", yearStart: YearStart = 1) => {
  const text = fillSpreadsheetWorkflow(place, { target: { kind, id: "u!LOCATION" }, period, yearStart, ziffrUrl: "https://ziffr.example/", secret: "zs_SECRET", workspace: "Acme" });
  return { text, flow: JSON.parse(text) as Flow };
};
const node = (flow: Flow, name: string) => flow.nodes.find((n) => n.name === name);
/** Every wire starts and ends at a node that is there. */
const wired = (flow: Flow) => {
  for (const [from, c] of Object.entries(flow.connections)) for (const name of [from, ...c.main.flat().map((l) => l.node)]) expect(node(flow, name), name).toBeDefined();
};

describe("the downloaded workflow", () => {
  it("has the address, folder or file and key in it, and nothing left to type", () => {
    for (const place of FOLDER_PLACES) for (const kind of ["folder", "file"] as const) {
      const { text, flow } = fill(place, kind);
      expect(text).not.toContain("REPLACE-WITH");
      expect(text).not.toContain("Header Auth");
      expect(flow.name).toContain("Acme");
      expect(text).toContain('"value": "https://ziffr.example"');
      expect(text).toContain("u!LOCATION");
      wired(flow);
      const sends = flow.nodes.filter((n) => n.name.endsWith("to Ziffr"));
      expect(sends).toHaveLength(2);
      for (const n of sends) {
        expect(n.credentials).toBeUndefined();
        expect(n.parameters.headerParameters).toEqual({ parameters: [{ name: "Authorization", value: "Bearer zs_SECRET" }] });
        expect(n.parameters.options).toMatchObject({ redirect: { redirect: { followRedirects: false } } });
      }
      expect(text.split("zs_SECRET")).toHaveLength(3);
      expect(text).toContain("## Start it by a call");
      expect(node(flow, "When to look")!.parameters).toEqual({ rule: { interval: [{ field: "cronExpression", expression: "0 9 1-7 * *" }] } });
      expect(text).toContain("first 7 days of every month");
      expect(text).not.toContain("Every day at 9");
    }
  });

  it("asks for exactly one file when the link named one", () => {
    for (const place of FOLDER_PLACES) {
      const { text, flow } = fill(place, "file");
      expect(node(flow, "List the folder")).toBeUndefined();
      expect(node(flow, "One per file")).toBeUndefined();
      expect(text).toContain("$('Settings').first().json.fileId");
      expect(text).not.toContain("folderId");
      expect(flow.connections["Find the file"].main[0][0].node).toBe("A spreadsheet?");
      expect(String(node(flow, "Find the file")!.parameters.url)).toMatch(/^=https:\/\/(graph\.microsoft\.com|www\.googleapis\.com)\//);
    }
  });

  it("fails the run when the one file is not a spreadsheet, and passes others over in a folder", () => {
    for (const place of FOLDER_PLACES) {
      const { flow } = fill(place, "file");
      expect(node(flow, "A spreadsheet?")!.type).toBe("n8n-nodes-base.if");
      expect(flow.connections["A spreadsheet?"].main.map((out) => out.map((l) => l.node))).toEqual([["Changed since the last look"], ["Not a spreadsheet"]]);
      expect(node(flow, "Not a spreadsheet")!.type).toBe("n8n-nodes-base.stopAndError");
      wired(flow);
      const folder = fill(place, "folder").flow;
      expect(node(folder, "Spreadsheets only")!.type).toBe("n8n-nodes-base.filter");
      expect(node(folder, "Not a spreadsheet")).toBeUndefined();
    }
  });

  it("starts quarters and years where the Fiscal Year does", () => {
    const cron = (p: Period, m: YearStart) => (node(fill("onedrive", "folder", p, m).flow, "When to look")!.parameters.rule as { interval: { expression: string }[] }).interval[0].expression;
    expect([cron("quarter", 2), cron("quarter", 4), cron("quarter", 12), cron("year", 4), cron("month", 4)]).toEqual(["0 9 1-10 2,5,8,11 *", "0 9 1-10 1,4,7,10 *", "0 9 1-10 3,6,9,12 *", "0 9 1-14 4 *", "0 9 1-7 * *"]);
  });

  it("knows until when a yearly key is needed", () => {
    expect(nextYearlyLooks("2027-01-02", 1)).toBe("2028-01-14");
    expect(nextYearlyLooks("2027-12-31", 1)).toBe("2028-01-14");
    expect(nextYearlyLooks("2027-01-02", 4)).toBe("2027-04-14");
  });

  it("looks after each day, week, quarter or year", () => {
    const cron = (p: Period) => (node(fill("onedrive", "folder", p).flow, "When to look")!.parameters.rule as { interval: { expression: string }[] }).interval[0].expression;
    expect([cron("day"), cron("week"), cron("quarter"), cron("year")]).toEqual(["0 9 * * *", "0 9 * * 1-5", "0 9 1-10 1,4,7,10 *", "0 9 1-14 1 *"]);
  });
});
