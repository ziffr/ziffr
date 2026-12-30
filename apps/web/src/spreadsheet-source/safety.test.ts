/**
 * The safety rules of spec 0147: the workbook is untrusted, formulas are never evaluated, labels stay text, and only
 * confirmed values, their periods and anchor labels leave the browser.
 */
import type { Place, PlaceSettings, SpreadsheetReader } from "@ziffr/core/spreadsheet-source";
import { beforeAll, describe, expect, it } from "vitest";

import { BUILT, WAITING, open, reader } from "./corpus";
import { HOSTILE_LABELS, monthHeaders, passwordProtected, workbookOf, zipBomb, type MadeCell } from "./hostile";

const SETTINGS: PlaceSettings = { scale: 1, sign: 1, percent: false, periodLength: "month", actuals: { kind: "up_to_last_completed" } };
const TODAY = "2026-04-15";
const made = (tabs: Record<string, MadeCell[][]>, name = "made.xlsx") => ({ name, bytes: workbookOf(tabs) });
const small = () => made({ P: [monthHeaders(3), ["Revenue", 1, 2, 3]] });

describe("the hostile files of these tests", () => {
  it("are what they claim to be", () => {
    expect(zipBomb(40).length).toBeLessThan(200_000);
    expect([...passwordProtected().slice(0, 4)]).toEqual([0xd0, 0xcf, 0x11, 0xe0]);
  });
});

describe.skipIf(!BUILT)(`reading untrusted files${WAITING}`, () => {
  let api: SpreadsheetReader;
  beforeAll(async () => {
    api = await reader();
  });

  const refusal = async (bytes: Uint8Array, limits?: Parameters<SpreadsheetReader["read"]>[1]) => {
    const result = await api.read({ name: "x.xlsx", bytes }, limits);
    return result.ok ? null : result.refusal;
  };

  it.each([
    ["a file too large", "too_large", { fileBytes: 100 }],
    ["too many tabs", "too_many_tabs", { tabs: 1 }],
    ["too many rows", "too_many_rows", { rows: 2 }],
    ["too many columns", "too_many_columns", { columns: 2 }],
  ] as const)("refuses %s", async (_, code, limits) => {
    const bytes = workbookOf({ A: [monthHeaders(3), ["Revenue", 1, 2, 3], ["Orders", 1, 2, 3]], B: [["x"]] });
    expect(await refusal(bytes, limits)).toBe(code);
  });

  it("refuses a zip bomb, with its own limits and with a lower one", async () => {
    expect(await refusal(zipBomb(40), { unpackedBytes: 10 * 1024 * 1024 })).toBe("unpacked_too_large");
    expect(await refusal(zipBomb(600))).toBe("unpacked_too_large");
  }, 60_000);

  it("refuses a password-protected file and rubbish, without throwing", async () => {
    expect(await refusal(passwordProtected())).toBe("password_protected");
    expect(await refusal(new Uint8Array([0x50, 0x4b, 3, 4, 9, 9, 9]))).toBe("unreadable");
    expect(await refusal(small().bytes.slice(0, 700))).toBe("unreadable");
  });

  it("reads the saved result of a formula and never works it out", async () => {
    const book = await open(api, made({ P: [monthHeaders(3), ["Revenue", { f: "1+1", v: 50 }, { f: 'INDIRECT("A1")', v: 60 }, 70]] }));
    const result = api.placeAt(book, { id: 1, name: "Revenue", otherNames: [] }, { tab: "P", cell: "D2" }, SETTINGS, TODAY);
    expect(result.ok && result.preview.map((v) => v.value)).toEqual([50, 60, 70]);
  });

  it.each(HOSTILE_LABELS)("keeps the label %s as text", async (label) => {
    const book = await open(api, made({ P: [monthHeaders(3), [label, 1, 2, 3]] }));
    const metric = { id: 1, name: "Revenue", otherNames: [] };
    const result = api.placeAt(book, metric, { tab: "P", cell: "D2" }, SETTINGS, TODAY);
    if (!result.ok) throw new Error(result.reason);
    expect(result.place.anchors).toContain(label);
    const reading = api.find([book], { id: 1, places: [result.place] }, { today: TODAY, previous: [], confirmed: [] });
    expect(reading.values.map((v) => v.value)).toEqual([1, 2, 3]);
    expect(({} as Record<string, unknown>).metricId).toBeUndefined();
  });

  it("lets only confirmed values, their periods and anchor labels leave the browser", async () => {
    const book = await open(
      api,
      made(
        {
          "Secret tab": [["Salary of a person", 98765]],
          P: [monthHeaders(5), ["Revenue", 11, 12, 13, 7001, 7002], ["Board bonus", 55555, 55556, 55557, 55558, 55559]],
        },
        "Confidential plan.xlsx",
      ),
    );
    const result = api.placeAt(book, { id: 1, name: "Revenue", otherNames: [] }, { tab: "P", cell: "D2" }, SETTINGS, TODAY);
    if (!result.ok) throw new Error(result.reason);
    const places: Place[] = [result.place];
    const reading = api.find([book], { id: 1, places }, { today: TODAY, previous: [], confirmed: [] });
    const out = api.outgoing(reading, { id: 1, places });
    expect(Object.keys(out).sort()).toEqual(["anchors", "values"]);
    expect(out.values).toEqual([1, 2, 3].map((m) => ({ metricId: 1, period: `2026-0${m}-01`, value: 10 + m })));
    expect(out.anchors.map((a) => a.metricId)).toEqual([1]);
    expect(JSON.stringify(out)).not.toMatch(/Salary|98765|Board|5555|7001|7002|Confidential|Secret/);
  });
});
