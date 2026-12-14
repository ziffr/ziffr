// Hostile files against the one way into an uploaded .pptx (spec 0118, ticket 2). Every file is built here.

import { strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it, vi } from "vitest";
import { barChart, chart, chartFrame, deck, paragraph, read, rels, run, series, textBox, workbook, zip } from "../test/pptx-deck";
import { fillPptx } from "./fill";
import { openPptx } from "./open";
import { PptxRefused } from "./xml";
import { zipEntries } from "./zip";

vi.mock("./zip", async (original) => {
  const real = await original<typeof import("./zip")>();
  return { ...real, zipEntries: vi.fn(real.zipEntries) };
});

const MiB = 1024 * 1024;
const box = textBox(2, paragraph(run("1")));
const TYPES = "http://schemas.openxmlformats.org/package/2006/content-types";
const MAIN = "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml";
const types = (main: string, more = "") => `<Types xmlns="${TYPES}"><Override PartName="/ppt/presentation.xml" ContentType="${main}"/>${more}</Types>`;

/** A deck with these further entries. */
const with_ = (extra: Record<string, string | Uint8Array>) => deck(box, { extra });
/** A deck whose chart has this workbook. */
const withBook = (book: Uint8Array) => deck(chartFrame(2, "c1"), { charts: [{ xml: chart(barChart(series(0, "B", [1, 2, 3]))), book }] });

/** The refusal of a file, by both ways in; undefined when it is opened. */
function code(bytes: Uint8Array) {
  const of = (open: () => unknown) => {
    try {
      open();
    } catch (error) {
      expect(error).toBeInstanceOf(PptxRefused);
      expect((error as PptxRefused).message).toMatch(/^This .+\.$/);
      return (error as PptxRefused).code;
    }
  };
  const direct = of(() => openPptx(bytes));
  expect(of(() => fillPptx(bytes, []))).toBe(direct);
  return direct;
}

/** Where the directory record of an entry stands. */
function record(file: Uint8Array, name: string): number {
  const data = Buffer.from(file);
  for (let at = data.indexOf("PK\x01\x02"); at >= 0; at = data.indexOf("PK\x01\x02", at + 1)) {
    if (data.toString("latin1", at + 46, at + 46 + data.readUInt16LE(at + 28)) === name) return at;
  }
  throw new Error(`no entry ${name}`);
}

/** The file with a number of one directory record changed, and the same number in the header beside the data unless
 * `local` is false. */
function patched(file: Uint8Array, name: string, offset: number, value: number, bytes: 2 | 4 = 4, local = true): Uint8Array {
  const out = Buffer.from(file);
  const at = record(file, name);
  const write = (to: number) => (bytes === 4 ? out.writeUInt32LE(value, to) : out.writeUInt16LE(value, to));
  write(at + offset);
  if (local) write(out.readUInt32LE(at + 42) + offset - 2);
  return out;
}

/** The file with every occurrence of a name replaced by one of the same length. */
const renamed = (file: Uint8Array, from: string, to: string) => Buffer.from(Buffer.from(file).toString("latin1").replaceAll(from, to), "latin1");

/** Bytes that do not compress to less than a part in a few. */
function noise(size: number): Uint8Array {
  const out = new Uint8Array(size);
  let x = 7;
  for (let i = 0; i < size; i++) out[i] = x = (x * 1103515245 + 12345) >>> 16;
  return out;
}

const compound = (name: string) => Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0]), Buffer.alloc(60), Buffer.from(name, "utf16le")]);

describe("what is opened", () => {
  it("opens a plain deck, with a workbook, an OLE object, a picture and a link to outside", () => {
    const file = deck(chartFrame(2, "c1"), {
      charts: [{ xml: chart(barChart(series(0, "B", [1, 2, 3]))) }],
      slideRels: [["h1", "hyperlink", "https://example.org/x"]],
      extra: {
        "ppt/embeddings/oleObject1.bin": compound("Ole10Native"),
        "ppt/media/image1.svg": '<?xml version="1.0"?><!DOCTYPE svg PUBLIC "x" "y"><svg/>',
        "ppt/drawings/vmlDrawing1.vml": "<xml><br></xml>",
        "customXml/item1.xml": Buffer.from("﻿<a/>", "utf16le"),
      },
    });
    expect(code(file)).toBeUndefined();
  });

  it("never follows a link to outside, even one that names a part of the file", () => {
    const xml = chart(barChart(series(0, "B", [1, 2, 3])));
    const file = deck(chartFrame(2, "c1"), {
      extra: { "ppt/charts/chart9.xml": xml, "ppt/slides/_rels/slide1.xml.rels": rels(["c1", "chart", "ppt/charts/chart9.xml", true]) },
    });
    const { outcomes } = fillPptx(file, [{ kind: "chart", slide: 1, shape: "2", series: [{ index: 0, values: [7, 8, 9] }] }]);
    expect(outcomes).toEqual([{ filled: false, reason: "no-such-place" }]);
  });
});

describe("what is not a presentation", () => {
  it("refuses other files, password-protected ones and a wrong main type", () => {
    expect(code(strToU8("not a zip at all, only some words"))).toBe("not-a-pptx");
    expect(code(new Uint8Array(3))).toBe("not-a-pptx");
    expect(code(zip({ "a.txt": "x" }))).toBe("not-a-pptx");
    expect(code(compound("PowerPoint Document"))).toBe("not-a-pptx");
    expect(code(compound("EncryptedPackage"))).toBe("password-protected");
    expect(code(patched(with_({}), "ppt/presentation.xml", 8, 1, 2))).toBe("password-protected");
    expect(code(with_({ "[Content_Types].xml": types("application/xml") }))).toBe("not-a-pptx");
    expect(code(with_({ "ppt/embeddings/oleObject1.bin": compound("EncryptedPackage") }))).toBe("password-protected");
  });
});

describe("zip bombs", () => {
  it("refuses a file over 20 MiB and a part over 10 MiB of XML", () => {
    expect(code(new Uint8Array(20 * MiB + 1))).toBe("too-large");
    expect(code(with_({ "ppt/big.xml": noise(10 * MiB + 1) }))).toBe("too-large");
    expect(code(with_({ "ppt/big.dat": Buffer.concat([Buffer.from('<?xml version="1.0"?><a>'), Buffer.from(Array.from(noise(10 * MiB), (b) => 97 + (b % 26))), Buffer.from("</a>")]) }))).toBe("too-large");
  });

  it("refuses a part over 1 MiB that unpacks more than 100 times", () => {
    expect(code(with_({ "ppt/media/zeros.bin": new Uint8Array(2 * MiB) }))).toBe("too-large");
    expect(code(with_({ "ppt/media/zeros.bin": new Uint8Array(MiB) }))).toBeUndefined();
  });

  it("refuses a size that is stated too large, and one that is not the real one", () => {
    const small = with_({ "ppt/media/a.bin": "abcdef" });
    expect(code(patched(small, "ppt/media/a.bin", 24, 300 * MiB))).toBe("too-large");
    expect(code(patched(small, "ppt/media/a.bin", 24, 100))).toBe("broken");
    expect(code(patched(small, "ppt/media/a.bin", 24, 2))).toBe("broken");
    // Stated small, really large: stopped while unpacking, not after.
    const bomb = with_({ "ppt/media/a.bin": new Uint8Array(50 * MiB) });
    expect(code(patched(bomb, "ppt/media/a.bin", 24, 10))).toBe("too-large");
    const xmlBomb = with_({ "ppt/a.xml": new Uint8Array(50 * MiB) });
    expect(code(patched(xmlBomb, "ppt/a.xml", 24, 10))).toBe("too-large");
  });

  it("refuses more than 200 MiB unpacked, the packages inside counted", () => {
    // 9 MiB parts that unpack about 60 times: under the ratio, over the total together.
    const part = new Uint8Array(9 * MiB);
    const tile = noise(1100);
    for (let at = 0; at < part.length; at += 65536) part.set(tile, at);
    const many = (count: number, prefix: string) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`${prefix}${i}.bin`, part]));
    expect(code(with_(many(23, "ppt/media/m")))).toBe("too-large");
    const book = workbook(undefined, many(12, "xl/media/m"));
    expect(code(with_({ ...many(11, "ppt/media/m"), "ppt/embeddings/b.xlsx": book }))).toBe("too-large");
  });

  it("refuses more than 2,000 entries, inside a workbook too, and too many in all", () => {
    const many = (count: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`x/${i}`, ""]));
    expect(code(with_(many(1990)))).toBeUndefined();
    expect(code(with_(many(2000)))).toBe("too-large");
    expect(code(withBook(workbook(undefined, many(2000))))).toBe("too-large");
    const book = workbook(undefined, many(1900));
    expect(code(with_(Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`ppt/embeddings/b${i}.xlsx`, book]))))).toBe("too-large");
  });

  it("refuses an entry count that does not match, and entries that share bytes", () => {
    const file = Buffer.from(with_({}));
    const fewer = Buffer.from(file);
    const count = file.readUInt16LE(file.length - 12);
    fewer.writeUInt16LE(count - 1, file.length - 14);
    fewer.writeUInt16LE(count - 1, file.length - 12);
    expect(code(fewer)).toBe("broken");
    const size = file.readUInt32LE(record(file, "[Content_Types].xml") + 20);
    expect(code(patched(file, "[Content_Types].xml", 20, size + 40))).toBe("broken");
  });
});

describe("entry names", () => {
  it("refuses paths out of the package and odd names", () => {
    for (const name of ["../up.xml", "ppt/../../up.xml", "/abs.xml", "ppt\\a.xml", "C:/a.xml", "ppt//a.xml", "./a.xml", "a\u0000.xml", "x".repeat(300)]) {
      expect(code(with_({ [name]: "<a/>" })), name).toBe("unsafe");
      expect(code(withBook(workbook(undefined, { [name]: "<a/>" }))), name).toBe("unsafe");
    }
  });

  it("refuses the same name twice, also when only upper and lower case differ", () => {
    const two = with_({ "ppt/aaaa.xml": "<a/>", "ppt/aaab.xml": "<b/>" });
    expect(code(renamed(two, "ppt/aaab.xml", "ppt/aaaa.xml"))).toBe("unsafe");
    expect(code(renamed(two, "ppt/aaab.xml", "ppt/AAAA.xml"))).toBe("unsafe");
  });

  it("refuses a name that differs between the directory and the data", () => {
    const file = Buffer.from(with_({ "ppt/aaaa.xml": "<a/>" }));
    file.write("ppt/bbbb.xml", file.indexOf("ppt/aaaa.xml"));
    expect(code(file)).toBe("broken");
  });
});

describe("XML", () => {
  it("refuses a DOCTYPE, entities, deep nesting and broken XML in any part, read or not", () => {
    const cases: [string, string][] = [
      ['<!DOCTYPE a [<!ENTITY x "y">]><a>&x;</a>', "unsafe"],
      ['<?xml version="1.0"?><!DOCTYPE a SYSTEM "http://example.org/a.dtd"><a/>', "unsafe"],
      ["<a>".repeat(101) + "</a>".repeat(101), "unsafe"],
      ["<a><b></a>", "broken"],
      ["<a>&x;</a>", "broken"],
      ["", "broken"],
    ];
    for (const [xml, expected] of cases) {
      expect(code(with_({ "customXml/item9.xml": xml })), xml).toBe(expected);
      expect(code(with_({ "ppt/slides/slide1.xml": xml })), xml).toBe(expected);
      expect(code(withBook(workbook(undefined, { "xl/other.xml": xml }))), xml).toBe(expected);
    }
    expect(code(with_({ "customXml/item9.xml": Buffer.from("﻿<!DOCTYPE a><a/>", "utf16le") }))).toBe("unsafe");
    expect(code(with_({ "ppt/other.dat": '<?xml version="1.0"?><!DOCTYPE a><a/>' }))).toBe("unsafe");
    expect(code(with_({ "ppt/drawings/a.vml": '<!DOCTYPE a [<!ENTITY x "y">]><a/>' }))).toBe("unsafe");
  });
});

describe("macros and active content", () => {
  it("refuses it by name, content type and relationship, whatever the part is called", () => {
    for (const name of ["ppt/vbaProject.bin", "ppt/activeX/activeX1.xml", "xl/macrosheets/sheet1.xml"]) {
      expect(code(with_({ [name]: "<a/>" })), name).toBe("active-content");
    }
    const declared = [
      "application/vnd.ms-office.vbaProject",
      "application/vnd.ms-office.activeX+xml",
      "application/vnd.ms-excel.macrosheet+xml",
      "application/vnd.ms-excel.sheet.macroEnabled.main+xml",
    ];
    for (const type of declared) {
      expect(code(with_({ "[Content_Types].xml": types(MAIN, `<Override PartName="/a.bin" ContentType="${type}"/>`) })), type).toBe("active-content");
      expect(code(withBook(workbook(undefined, { "[Content_Types].xml": `<Types xmlns="${TYPES}"><Default Extension="bin" ContentType="${type}"/></Types>` }))), type).toBe("active-content");
    }
    expect(code(with_({ "[Content_Types].xml": types("application/vnd.ms-powerpoint.presentation.macroEnabled.main+xml") }))).toBe("active-content");
    for (const type of ["vbaProject", "vbaData", "control", "ctrlProp", "activeXControlBinary", "xlMacrosheet"]) {
      expect(code(deck(box, { slideRels: [["m1", type, "../media/data1.bin"]] })), type).toBe("active-content");
      expect(code(withBook(workbook(undefined, { "xl/_rels/other.xml.rels": rels(["m1", type, "data1.bin", true]) }))), type).toBe("active-content");
    }
  });

  it("refuses macros inside an embedded object of the older kind", () => {
    expect(code(with_({ "ppt/embeddings/oleObject1.bin": compound("_VBA_PROJECT") }))).toBe("active-content");
  });
});

describe("packages inside the file", () => {
  const inner = (extra: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(extra).map(([n, v]) => [n, strToU8(v)])));

  it("applies the same checks whatever the entry is called, and one level further down", () => {
    const macros = inner({ "word/vbaProject.bin": "x" });
    expect(code(with_({ "ppt/embeddings/oleObject1.bin": macros }))).toBe("active-content");
    expect(code(with_({ "ppt/media/image1.png": macros }))).toBe("active-content");
    expect(code(withBook(workbook(undefined, { "xl/embeddings/doc.docx": macros })))).toBe("active-content");
  });

  it("refuses packages nested too deeply and a workbook that is not a ZIP", () => {
    let nest = inner({ "a.xml": "<a/>" });
    for (let i = 0; i < 3; i++) nest = zipSync({ "in.xlsx": nest });
    expect(code(with_({ "ppt/embeddings/a.xlsx": nest }))).toBe("unsafe");
    expect(code(with_({ "ppt/embeddings/a.xlsx": "not a zip at all, only some words" }))).toBe("not-a-pptx");
    // Bytes before the ZIP would hide it from a look at the first bytes; the name still has it opened.
    expect(code(with_({ "ppt/embeddings/a.xlsx": Buffer.concat([Buffer.from("junk"), Buffer.from(workbook())]) }))).toBe("broken");
  });
});

describe("more than memory and time allow", () => {
  // Varied, so that they stay under the unpacking ratio.
  const elements = (count: number) => `<a>${Array.from({ length: count }, (_, i) => `<b n="${(i * 7919) % 100003}"/>`).join("")}</a>`;

  it("refuses a part with too many elements, attributes or pieces of text", () => {
    expect(code(with_({ "ppt/a.xml": elements(200_000) }))).toBeUndefined();
    expect(code(with_({ "ppt/a.xml": elements(260_000) }))).toBe("too-large");
    expect(code(withBook(workbook(undefined, { "xl/a.xml": elements(260_000) })))).toBe("too-large");
    const attributes = `<a ${Array.from({ length: 500_001 }, (_, i) => `x${i}=""`).join(" ")}/>`;
    expect(code(with_({ "ppt/a.xml": attributes }))).toBe("too-large");
    const texts = `<a>${Array.from({ length: 300_000 }, (_, i) => `<![CDATA[${i % 977}]]><![CDATA[]]>`).join("")}</a>`;
    expect(code(with_({ "ppt/a.xml": texts }))).toBe("too-large");
  });

  it("refuses too many in all parts together, the packages inside counted", () => {
    const part = elements(240_000);
    const many = (count: number, prefix: string) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`${prefix}${i}.xml`, part]));
    expect(code(with_(many(5, "ppt/p")))).toBeUndefined();
    expect(code(with_({ ...many(4, "ppt/p"), "ppt/embeddings/b.xlsx": workbook(undefined, many(3, "xl/p")) }))).toBe("too-large");
  });

  it("opens a workbook once, however many charts share it, and keeps what each wrote", () => {
    const xml = (column: string) => chart(barChart(series(0, column, [1, 2, 3])));
    const shared = rels(["rId1", "package", "../embeddings/book1.xlsx"]);
    const file = deck(chartFrame(2, "c1") + chartFrame(3, "c2"), { charts: [{ xml: xml("B") }, { xml: xml("C") }], extra: {} });
    const parts = unzipSync(file);
    parts["ppt/charts/_rels/chart2.xml.rels"] = strToU8(shared);
    delete parts["ppt/embeddings/book2.xlsx"];
    vi.mocked(zipEntries).mockClear();
    const { file: out, outcomes } = fillPptx(zipSync(parts), [
      { kind: "chart", slide: 1, shape: "2", series: [{ index: 0, values: [71, 72, 73] }] },
      { kind: "chart", slide: 1, shape: "3", series: [{ index: 0, values: [81, 82, 83] }] },
    ]);
    expect(outcomes.map((o) => o.filled)).toEqual([true, true]);
    expect(zipEntries).toHaveBeenCalledTimes(2);
    const sheet = read(unzipSync(out)["ppt/embeddings/book1.xlsx"], "xl/worksheets/sheet1.xml");
    expect(sheet).toContain("<v>71</v>");
    expect(sheet).toContain("<v>83</v>");
  });
});

describe("add-ins and macros by any spelling", () => {
  it("refuses web add-ins, in the file and in a workbook", () => {
    for (const name of ["ppt/webextensions/webextension1.xml", "xl/webextensions/taskpanes.xml"]) {
      expect(code(with_({ [name]: "<a/>" })), name).toBe("active-content");
    }
    for (const type of ["application/vnd.ms-office.webextension+xml", "application/vnd.ms-office.webextensiontaskpanes+xml"]) {
      const more = `<Override PartName="/a.xml" ContentType="${type}"/>`;
      expect(code(with_({ "[Content_Types].xml": types(MAIN, more) })), type).toBe("active-content");
      expect(code(withBook(workbook(undefined, { "[Content_Types].xml": `<Types xmlns="${TYPES}">${more}</Types>` }))), type).toBe("active-content");
    }
    for (const type of ["webextension", "webextensiontaskpanes"]) {
      const link = `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="w" Type="http://schemas.microsoft.com/office/2011/relationships/${type}" Target="a.xml"/></Relationships>`;
      expect(code(with_({ "_rels/other.xml.rels": link })), type).toBe("active-content");
      expect(code(withBook(workbook(undefined, { "xl/_rels/other.xml.rels": link }))), type).toBe("active-content");
    }
  });

  it("refuses macros in any case, Excel 4 macro sheets, and an old .xls with macros", () => {
    for (const name of ["_vba_project", "_Vba_Project", "_VBA_PROJECT_CUR"]) {
      expect(code(with_({ "ppt/embeddings/oleObject1.bin": compound(name) })), name).toBe("active-content");
      expect(code(with_({ "ppt/embeddings/old.xls": compound(name) })), name).toBe("active-content");
    }
    expect(code(with_({ "XL/MacroSheets/sheet1.xml": "<a/>" }))).toBe("active-content");
    const intl = `<Override PartName="/a.xml" ContentType="application/vnd.ms-excel.intlmacrosheet+xml"/>`;
    expect(code(with_({ "[Content_Types].xml": types(MAIN, intl) }))).toBe("active-content");
  });

  it("leaves an old .xls unopened", () => {
    const file = deck(chartFrame(2, "c1"), {
      extra: {
        "ppt/charts/chart1.xml": chart(barChart(series(0, "B", [1, 2, 3]))),
        "ppt/charts/_rels/chart1.xml.rels": rels(["rId1", "package", "../embeddings/old.xls"]),
        "ppt/embeddings/old.xls": compound("Workbook"),
      },
      slideRels: [["c1", "chart", "../charts/chart1.xml"]],
    });
    const { file: out, outcomes } = fillPptx(file, [{ kind: "chart", slide: 1, shape: "2", series: [{ index: 0, values: [7, 8, 9] }] }]);
    expect(outcomes).toEqual([{ filled: false, reason: "unreadable-chart" }]);
    expect(unzipSync(out)["ppt/embeddings/old.xls"]).toEqual(new Uint8Array(compound("Workbook")));
  });
});

describe("what another reader could see differently", () => {
  it("refuses XML that is not UTF-8 or UTF-16, by byte order mark and declaration", () => {
    const declared = (encoding: string) => `<?xml version="1.0" encoding="${encoding}"?><a/>`;
    const cases = [
      declared("UTF-7"),
      declared("ISO-8859-1"),
      declared("windows-1252"),
      declared("UTF-16"),
      Buffer.from(`﻿${declared("UTF-8")}`, "utf16le"),
      Buffer.from([0xff, 0xfe, 0, 0, 0x3c, 0, 0, 0]),
      Buffer.from([0, 0, 0xfe, 0xff, 0, 0, 0, 0x3c]),
      Buffer.from("<a>\xe9</a>", "latin1"),
    ];
    for (const xml of cases) {
      expect(code(with_({ "customXml/item9.xml": xml })), String(xml)).toBe("unsafe");
      expect(code(withBook(workbook(undefined, { "xl/other.xml": xml }))), String(xml)).toBe("unsafe");
    }
    expect(code(with_({ "customXml/item9.xml": declared("utf-8") }))).toBeUndefined();
    expect(code(with_({ "customXml/item9.xml": Buffer.from(`﻿${declared("UTF-16")}`, "utf16le") }))).toBeUndefined();
  });

  it("refuses a header beside the data that states another method or size, inside a workbook too", () => {
    const book = workbook(undefined, { "xl/a.bin": "abcdef" });
    const cases: [number, number, 2 | 4][] = [
      [10, 0, 2],
      [20, 1, 4],
      [24, 7, 4],
      [24, 0, 4],
    ];
    for (const [offset, value, bytes] of cases) {
      // Only the header beside the data is changed: the directory record is put back.
      const both = Buffer.from(patched(book, "xl/a.bin", offset, value, bytes));
      const at = record(book, "xl/a.bin") + offset;
      both.set(book.subarray(at, at + bytes), at);
      expect(code(withBook(both)), `${offset}:${value}`).toBe("broken");
    }
  });
});
