import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GUIDE_ROWS, googleScript } from "./sheet-connect-script";

const guide = readFileSync(join(__dirname, "../../../docs/guides/spreadsheets.md"), "utf8");

describe("the Google Sheets script", () => {
  it("is the one the guide shows", () => {
    const shown = guide.split('```js skip="runs inside Google Sheets"\n')[1].split("\n```")[0];
    expect(shown + "\n").toBe(googleScript("https://app.ziffr.net", GUIDE_ROWS));
  });

  it("puts rows in as literals only", () => {
    const rows = [{ metric: "a", cell: `'He said "x" </script>\u2028'!A1` }];
    const script = googleScript("https://app.ziffr.net", rows);
    expect(script).not.toContain("\u2028");
    const back = new Function(`${script.split("/** Run this once")[0]}; return ROWS;`)() as string[][];
    expect(back).toEqual([["a", rows[0].cell, "", ""]]);
  });
});
