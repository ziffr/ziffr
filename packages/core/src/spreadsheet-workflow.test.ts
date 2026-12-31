import { describe, expect, it } from "vitest";
import { fillSpreadsheetWorkflow, folderLocation, FOLDER_PLACES } from "./spreadsheet-workflow";

const token = (link: string) => `u!${Buffer.from(link).toString("base64url")}`;
const DRIVE = "https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQ";

describe("the pasted folder link", () => {
  it("becomes Google's folder id or Microsoft's share token", () => {
    expect(folderLocation("google-drive", ` ${DRIVE}?usp=sharing `)).toBe("1AbCdEfGhIjKlMnOpQ");
    expect(folderLocation("google-drive", "https://drive.google.com/drive/u/1/folders/1AbCdEfGhIjKlMnOpQ")).toBe("1AbCdEfGhIjKlMnOpQ");
    for (const link of ["https://1drv.ms/f/s!abc", "https://contoso-my.sharepoint.com/:f:/g/personal/x/abc"]) expect(folderLocation("onedrive", link)).toBe(token(link));
    const site = "https://contoso.sharepoint.com/:f:/s/team/abc";
    expect(folderLocation("sharepoint", site)).toBe(token(site));
    expect(folderLocation("sharepoint", `https://teams.microsoft.com/l/file/1?objectUrl=${encodeURIComponent(site)}`)).toBe(token(site));
  });

  it("refuses anything else", () => {
    for (const link of [undefined, "", "not a link", "http://1drv.ms/f/x", "https://user@1drv.ms/f/x", "https://1drv.ms:8443/x", "https://evil.example/f", "https://sharepoint.com.evil.example/x", `https://1drv.ms/${"a".repeat(900)}`, "={{ $env }}"]) {
      expect(() => folderLocation("onedrive", link)).toThrow("folder");
    }
    expect(() => folderLocation("sharepoint", "https://1drv.ms/f/x")).toThrow();
    for (const link of ["https://drive.google.com/drive/folders/={{1}}", "https://evil.example/drive/folders/1AbCdEfGhIjKlMnOpQ", "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQ"]) {
      expect(() => folderLocation("google-drive", link)).toThrow();
    }
  });
});

describe("the downloaded workflow", () => {
  it("has the address, folder and key in it, and nothing left to type", () => {
    for (const place of FOLDER_PLACES) {
      const text = fillSpreadsheetWorkflow(place, { location: "u!LOCATION", ziffrUrl: "https://ziffr.example/", secret: "zs_SECRET", workspace: "Acme" });
      const flow = JSON.parse(text) as { name: string; nodes: { name: string; credentials?: object; parameters: { options?: unknown; headerParameters?: unknown } }[] };
      expect(text).not.toContain("REPLACE-WITH");
      expect(text).not.toContain("Header Auth");
      expect(flow.name).toContain("Acme");
      expect(text).toContain('"value": "https://ziffr.example"');
      expect(text).toContain("u!LOCATION");
      const sends = flow.nodes.filter((n) => n.name.endsWith("to Ziffr"));
      expect(sends).toHaveLength(2);
      for (const n of sends) {
        expect(n.credentials).toBeUndefined();
        expect(n.parameters.headerParameters).toEqual({ parameters: [{ name: "Authorization", value: "Bearer zs_SECRET" }] });
        expect(n.parameters.options).toMatchObject({ redirect: { redirect: { followRedirects: false } } });
      }
      expect(text.split("zs_SECRET")).toHaveLength(3);
      expect(text).toContain("## Start it by a call");
    }
  });
});
