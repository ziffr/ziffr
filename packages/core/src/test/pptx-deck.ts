// A made-up PowerPoint file for the tests of packages/core/src/pptx: only the parts those read, written by hand.

import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

const NS = [
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"',
  'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"',
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"',
  'xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"',
  'xmlns:c15="http://schemas.microsoft.com/office/drawing/2012/chart"',
  'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"',
].join(" ");
const SHEET_NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/";

export const rels = (...list: [string, string, string, boolean?][]) =>
  `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list
    .map(([id, type, target, external]) => `<Relationship Id="${id}" Type="${REL}${type}" Target="${target}"${external ? ' TargetMode="External"' : ""}/>`)
    .join("")}</Relationships>`;

export const zip = (files: Record<string, string | Uint8Array>) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([n, v]) => [n, typeof v === "string" ? strToU8(v) : v])));

export const read = (file: Uint8Array, name: string) => strFromU8(unzipSync(file)[name]);
export const names = (file: Uint8Array) => Object.keys(unzipSync(file));

export const run = (text: string, props = "") => `<a:r><a:rPr lang="en-US"${props}/><a:t>${text}</a:t></a:r>`;
export const paragraph = (...content: string[]) => `<a:p>${content.join("")}</a:p>`;
const nv = (tag: string, id: number, extra = "") => `<p:${tag}><p:cNvPr id="${id}" name="s${id}"/>${extra}</p:${tag}>`;
export const textBox = (id: number, ...paragraphs: string[]) => `<p:sp>${nv("nvSpPr", id)}<p:txBody><a:bodyPr/>${paragraphs.join("")}</p:txBody></p:sp>`;
export const group = (id: number, inner: string) => `<p:grpSp>${nv("nvGrpSpPr", id)}${inner}</p:grpSp>`;
export const frame = (id: number, uri: string, inner: string, custom = "") =>
  `<p:graphicFrame>${nv("nvGraphicFramePr", id, custom)}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/${uri}">${inner}</a:graphicData></a:graphic></p:graphicFrame>`;
export const table = (id: number, rows: string[][]) =>
  frame(
    id,
    "drawingml/2006/table",
    `<a:tbl>${rows.map((r) => `<a:tr h="1">${r.map((c) => `<a:tc><a:txBody><a:bodyPr/>${paragraph(run(c))}</a:txBody></a:tc>`).join("")}</a:tr>`).join("")}</a:tbl>`,
  );
export const chartFrame = (id: number, rel: string, custom = "") => frame(id, "drawingml/2006/chart", `<c:chart r:id="${rel}"/>`, custom);

const cache = (kind: "num" | "str", ref: string, values: (string | number)[]) =>
  `<c:${kind}Ref><c:f>${ref}</c:f><c:${kind}Cache>${kind === "num" ? "<c:formatCode>General</c:formatCode>" : ""}<c:ptCount val="${values.length}"/>${values
    .map((v, i) => `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`)
    .join("")}</c:${kind}Cache></c:${kind}Ref>`;

export const series = (idx: number, column: string, values: number[], labels = "", extra = "", categories = ["Jan", "Feb", "Mar"]) =>
  `<c:ser><c:idx val="${idx}"/><c:order val="${idx}"/>${labels}<c:cat>${cache("str", "Sheet1!$A$2:$A$4", categories)}</c:cat><c:val>${cache("num", `Sheet1!$${column}$2:$${column}$4`, values)}</c:val>${extra}</c:ser>`;

export const chart = (plot: string, extra = "", external = "rId1") =>
  `<?xml version="1.0"?><c:chartSpace ${NS}><c:date1904 val="0"/>${extra}<c:chart><c:plotArea>${plot}</c:plotArea></c:chart><c:externalData r:id="${external}"/></c:chartSpace>`;

export const barChart = (...list: string[]) => `<c:barChart><c:barDir val="col"/>${list.join("")}</c:barChart>`;

const cell = (ref: string, value: string | number) => (typeof value === "number" ? `<c r="${ref}" s="1"><v>${value}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${value}</t></is></c>`);

/** A workbook with months in A2:A4, two series beside them and a column the chart does not show. */
export const workbook = (rows?: string, sheetExtra: Record<string, string | Uint8Array> = {}) =>
  zip({
    "xl/workbook.xml": `<workbook ${SHEET_NS}><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": rels(["rId1", "worksheet", "worksheets/sheet1.xml"]),
    "xl/worksheets/sheet1.xml": `<worksheet ${SHEET_NS}><sheetData>${
      rows ??
      [["", "Sales", "Cost", "Note"], ["Jan", 1, 4, "keep"], ["Feb", 2, 5, "keep"], ["Mar", 3, 6, "keep"]]
        .map((values, r) => `<row r="${r + 1}">${values.map((v, c) => cell(`${"ABCD"[c]}${r + 1}`, v)).join("")}</row>`)
        .join("")
    }</sheetData></worksheet>`,
    ...sheetExtra,
  });

/** A file with one slide of the given shapes; `charts` become ppt/charts/chartN.xml, reached by rId "cN". */
export function deck(
  shapes: string,
  options: { charts?: { xml: string; book?: Uint8Array; linked?: boolean }[]; extra?: Record<string, string | Uint8Array>; slideRels?: [string, string, string][] } = {},
) {
  const files: Record<string, string | Uint8Array> = {
    "[Content_Types].xml": `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/></Types>`,
    "_rels/.rels": rels(["rId1", "officeDocument", "ppt/presentation.xml"], ["rId2", "metadata/thumbnail", "docProps/thumbnail.jpeg"]),
    "docProps/thumbnail.jpeg": "old picture",
    "[trash]/0000.dat": "old leftovers",
    "ppt/presentation.xml": `<p:presentation ${NS}><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>`,
    "ppt/_rels/presentation.xml.rels": rels(["rId1", "slide", "slides/slide1.xml"]),
    "ppt/slides/slide1.xml": `<?xml version="1.0"?>\r\n<p:sld ${NS}><p:cSld><p:spTree>${shapes}</p:spTree></p:cSld></p:sld>`,
    "ppt/notesSlides/notesSlide1.xml": `<p:notes ${NS}>${paragraph(run("Sales were 41"))}</p:notes>`,
    ...options.extra,
  };
  const slideRels: [string, string, string][] = [...(options.slideRels ?? [])];
  (options.charts ?? []).forEach((c, i) => {
    const n = i + 1;
    slideRels.push([`c${n}`, "chart", `../charts/chart${n}.xml`]);
    files[`ppt/charts/chart${n}.xml`] = c.xml;
    files[`ppt/charts/_rels/chart${n}.xml.rels`] = c.linked
      ? rels(["rId1", "oleObject", "file:///C:/somewhere/book.xlsx", true])
      : rels(["rId1", "package", `../embeddings/book${n}.xlsx`]);
    if (!c.linked) files[`ppt/embeddings/book${n}.xlsx`] = c.book ?? workbook();
  });
  files["ppt/slides/_rels/slide1.xml.rels"] = rels(...slideRels);
  return zip(files);
}
