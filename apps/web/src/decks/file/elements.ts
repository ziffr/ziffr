// The XML of everything a slide of a deck draws (spec 0069; GLOSSARY: Slide, Theme): PresentationML and DrawingML for
// text boxes, shapes, lines, connectors, groups (so charts), tables, pictures and the slide's placeholders. Colours name
// the file's theme and fonts its heading and text face, so changing them in PowerPoint reaches every slide. Every word
// goes through the escaping of ./xml. Pure.
import { ARROW_TIP, boundsOf, ROUND, type Box, type ConnectorObj, type LineObj, type Obj, type Para, type PictureObj, type Run, type ShapeObj, type TableObj, type TextBody, type TextObj } from "@ziffr/core/deck-drawing/objects";
import { hexOf, paintOf, type Emphasis, type Role, type Slots } from "@ziffr/core/deck-drawing/theme";
import { plainPaint, type PlainPaint } from "./plain";
import { emu, esc, hundredths, type Links } from "./xml";

/** What the writers need to turn a role into a colour, and how Google Slides needs things said. */
export type Look = {
  slots: Slots;
  emphasis: Emphasis;
  /** A file for Google Slides: it reads some things differently from PowerPoint and Keynote. */
  google: boolean;
  /** A plain file, for the person's own template: its own colour places, and line spacing that follows the size. */
  plain: boolean;
  /** The family name of the text face. */
  bodyFamily: string;
};

/** A colour as six hex digits; black for anything else, so no value of a Theme can leave its attribute. */
export const hex = (colour: string): string => (/^#[0-9a-f]{6}$/i.test(colour) ? colour.slice(1).toUpperCase() : "000000");

/** The font of a bullet or number: the text's own. Google Slides does not follow that, so its file names the family. */
export const bulletFont = (look: Look): string => (look.google ? `<a:buFont typeface="${esc(look.bodyFamily)}"/>` : "<a:buFontTx/>");

/**
 * Line spacing. PowerPoint takes exact points. Google Slides reads those as a share of its own line, about 1.2 times
 * the size, and spreads the lines by a fifth; its file therefore says the share. So does a plain file: its lines then
 * grow with the sizes of another template, and it may be opened in any of the three.
 */
export function lineSpacing(look: Look, size: number, line: number): string {
  const spacing = look.google || look.plain ? `<a:spcPct val="${Math.round((line / 1.2) * 100000)}"/>` : `<a:spcPts val="${hundredths(size * line)}"/>`;
  return `<a:lnSpc>${spacing}</a:lnSpc>`;
}

/** The names a slide uses for the theme's two dark and two light places. */
const SCHEME: Partial<Record<keyof Slots, string>> = { dk1: "tx1", lt1: "bg1", dk2: "tx2", lt2: "bg2" };

const share = (v: number) => Math.round(v * 100000);

/** A role as a reference to the theme's colour, with the pale roles' changes and an opacity. Google Slides does not
 * apply the changes, so its file says a pale colour itself. */
export function color(look: Look, role: Role, opacity?: number): string {
  const paint: PlainPaint = look.plain ? plainPaint(role) : paintOf(look.slots, role, look.emphasis);
  const through = opacity === undefined && paint.alpha === undefined ? undefined : (opacity ?? 1) * (paint.alpha ?? 1);
  const alpha = through === undefined ? "" : `<a:alpha val="${share(Math.min(1, Math.max(0, through)))}"/>`;
  if (look.google && paint.lumMod !== undefined) {
    const literal = hex(hexOf(look.slots, role, look.emphasis));
    return `<a:srgbClr val="${literal}">${alpha}</a:srgbClr>`;
  }
  const mods =
    (paint.satMod !== undefined && paint.satMod !== 1 ? `<a:satMod val="${share(paint.satMod)}"/>` : "") +
    (paint.lumMod !== undefined ? `<a:lumMod val="${share(paint.lumMod)}"/>` : "") +
    // An offset of nothing is left out; a negative one is allowed.
    (paint.lumOff !== undefined ? `<a:lumOff val="${share(paint.lumOff)}"/>` : "") +
    alpha;
  return `<a:schemeClr val="${SCHEME[paint.slot] ?? paint.slot}">${mods}</a:schemeClr>`;
}

const solid = (look: Look, role: Role, opacity?: number) => `<a:solidFill>${color(look, role, opacity)}</a:solidFill>`;

/** How a run of words looks, with nothing left to inherit. */
export type RunStyle = { size: number; color: Role; bold: boolean; face: "head" | "body"; caps?: boolean; track?: number };

/** The look of a run: its own, else its paragraph's, else its text's. */
export const styleOf = (body: TextBody, para: Para, run?: Run): RunStyle => ({
  size: run?.size ?? para.size ?? body.size,
  color: run?.color ?? para.color ?? body.color,
  bold: run?.bold ?? para.bold ?? body.bold,
  face: run?.face ?? para.face ?? body.face,
  caps: body.caps,
  track: body.track,
});

function runProperties(look: Look, s: RunStyle, link: string | null = null, tag = "a:rPr"): string {
  const spacing = s.track ? ` spc="${hundredths(s.track * s.size)}"` : "";
  const caps = s.caps ? ' cap="all"' : "";
  const font = s.face === "head" ? "+mj" : "+mn";
  return (
    `<${tag} lang="en-GB" sz="${hundredths(s.size)}" b="${s.bold ? 1 : 0}" kern="100"${caps}${spacing} dirty="0">${solid(look, s.color)}` +
    `<a:latin typeface="${font}-lt"/><a:cs typeface="${font}-cs"/>${link ? `<a:hlinkClick r:id="${link}"/>` : ""}</${tag}>`
  );
}

/** The words of a run as XML, a line break written as one. */
export const lines = (words: string, properties: string, breakProperties: string) =>
  words
    .split("\n")
    .map((t) => (t ? `<a:r>${properties}<a:t>${esc(t)}</a:t></a:r>` : ""))
    .join(`<a:br>${breakProperties}</a:br>`);

const ALIGN = { left: "l", center: "ctr", right: "r" } as const;
const ANCHOR = { top: "t", middle: "ctr", bottom: "b" } as const;

/** The name PowerPoint has for a text's alignment. */
export const align = (body: TextBody): string => ALIGN[body.align];

function paragraph(look: Look, links: Links, body: TextBody, para: Para, index: number): string {
  const size = para.size ?? body.size;
  const line = para.line ?? body.line;
  const before = index ? (para.spaceBefore ?? 0) : 0;
  const after = index < body.paras.length - 1 ? (para.spaceAfter ?? 0) : 0;
  const indent = para.bullet ? ` marL="${emu(18)}" indent="${-emu(16)}"` : ' marL="0" indent="0"';
  let bullet = "<a:buNone/>";
  if (para.bullet === "dot") bullet = `${bulletFont(look)}<a:buChar char="•"/>`;
  if (para.bullet === "number") bullet = `${bulletFont(look)}<a:buAutoNum type="arabicPeriod"/>`;
  const runs = para.runs
    .map((r) => {
      const style = styleOf(body, para, r);
      const plain = runProperties(look, style);
      const link = r.href ? links.link(r.href) : null;
      return lines(r.t, link ? runProperties(look, style, link) : plain, plain);
    })
    .join("");
  return (
    `<a:p><a:pPr${indent} algn="${align(body)}">${lineSpacing(look, size, line)}` +
    `<a:spcBef><a:spcPts val="${hundredths(before)}"/></a:spcBef><a:spcAft><a:spcPts val="${hundredths(after)}"/></a:spcAft>${bullet}</a:pPr>` +
    `${runs}${runProperties(look, styleOf(body, para), null, "a:endParaRPr")}</a:p>`
  );
}

/** A text box's own settings: wrapping, padding and where its words stand. */
export function bodyProperties(body: TextBody): string {
  const [l, t, r, b] = body.inset;
  return `<a:bodyPr wrap="${body.wrap ? "square" : "none"}" lIns="${emu(l)}" tIns="${emu(t)}" rIns="${emu(r)}" bIns="${emu(b)}" rtlCol="0" anchor="${ANCHOR[body.valign]}" vertOverflow="overflow" horzOverflow="overflow"><a:noAutofit/></a:bodyPr>`;
}

const txBody = (look: Look, links: Links, body: TextBody) =>
  `<p:txBody>${bodyProperties(body)}<a:lstStyle/>${body.paras.map((p, i) => paragraph(look, links, body, p, i)).join("")}</p:txBody>`;

const place = (r: Box) => `<a:off x="${emu(r.x)}" y="${emu(r.y)}"/><a:ext cx="${Math.max(0, emu(r.w))}" cy="${Math.max(0, emu(r.h))}"/>`;

/** A rectangle as a shape's place and size. */
export const xfrm = (r: Box, flips = "", tag = "a:xfrm"): string => `<${tag}${flips}>${place(r)}</${tag}>`;

const named = (id: number, name: string, alt?: string) => `<p:cNvPr id="${id}" name="${esc(name)}"${alt ? ` descr="${esc(alt)}"` : ""}/>`;

const noLine = "<a:ln><a:noFill/></a:ln>";

/** A preset's adjustments: an arrow's point reaches as far in as the drawing says; every other shape keeps its own. */
const adjust = (shape: ShapeObj | undefined) =>
  shape?.shape === "homePlate" ? `<a:avLst><a:gd name="adj" fmla="val ${ARROW_TIP * 100_000}"/></a:avLst>`
  : shape?.shape === "roundRect" ? `<a:avLst><a:gd name="adj" fmla="val ${Math.round(Math.min(0.5, ROUND / Math.min(shape.w, shape.h)) * 100_000)}"/></a:avLst>`
  : "<a:avLst/>";

/** A text box or a preset shape. */
function shapeXml(look: Look, links: Links, o: ShapeObj | TextObj, id: number): string {
  const shape = o.type === "text" ? undefined : o;
  const stroke = shape?.stroke;
  // A screen border lies inside its box; a PowerPoint outline is centred on the edge.
  const half = stroke ? stroke.width / 2 : 0;
  const rect = { x: o.x + half, y: o.y + half, w: o.w - 2 * half, h: o.h - 2 * half };
  const fill = shape?.fill ? solid(look, shape.fill, shape.opacity) : "<a:noFill/>";
  const line = stroke ? `<a:ln w="${emu(stroke.width)}">${solid(look, stroke.color)}${stroke.dash ? '<a:prstDash val="dash"/>' : ""}</a:ln>` : noLine;
  return (
    `<p:sp><p:nvSpPr>${named(id, o.id, o.alt)}<p:cNvSpPr${shape ? "" : ' txBox="1"'}/><p:nvPr/></p:nvSpPr>` +
    `<p:spPr>${xfrm(rect)}<a:prstGeom prst="${shape?.shape ?? "rect"}">${adjust(shape)}</a:prstGeom>${fill}${line}</p:spPr>${o.body ? txBody(look, links, o.body) : ""}</p:sp>`
  );
}

/** A line, or a connector glued to two shapes of the same slide. */
function lineXml(look: Look, o: LineObj | ConnectorObj, id: number, ids: ReadonlyMap<string, number>): string {
  const flips = `${o.x2 < o.x1 ? ' flipH="1"' : ""}${o.y2 < o.y1 ? ' flipV="1"' : ""}`;
  let binding = "";
  let preset = "line";
  let dash = "";
  if (o.type === "connector") {
    // Connection sites of a rectangle: 0 top, 1 left, 2 bottom, 3 right.
    const from = ids.get(o.from);
    const to = ids.get(o.to);
    binding = `${from ? `<a:stCxn id="${from}" idx="3"/>` : ""}${to ? `<a:endCxn id="${to}" idx="1"/>` : ""}`;
    preset = Math.abs(o.y2 - o.y1) < 0.5 ? "straightConnector1" : "bentConnector3";
  } else {
    // The preset dash: Google Slides draws a custom one as dash and dot.
    dash = o.dash ? '<a:prstDash val="dash"/>' : "";
  }
  const head = o.type === "line" && o.arrow ? '<a:tailEnd type="triangle" w="med" len="med"/>' : "";
  return (
    `<p:cxnSp><p:nvCxnSpPr>${named(id, o.id, o.alt)}<p:cNvCxnSpPr>${binding}</p:cNvCxnSpPr><p:nvPr/></p:nvCxnSpPr>` +
    `<p:spPr>${xfrm(boundsOf(o), flips)}<a:prstGeom prst="${preset}"><a:avLst/></a:prstGeom><a:ln w="${emu(o.width)}">${solid(look, o.color)}${dash}${head}</a:ln></p:spPr></p:cxnSp>`
  );
}

function tableXml(look: Look, links: Links, o: TableObj, id: number): string {
  const edge = (tag: string, border?: { color: Role; width: number }) =>
    border ? `<a:${tag} w="${emu(border.width)}">${solid(look, border.color)}</a:${tag}>` : `<a:${tag} w="0"><a:noFill/></a:${tag}>`;
  const grid = o.cols.map((c) => `<a:gridCol w="${emu(c)}"/>`).join("");
  const rows = o.rows
    .map((row, r) => {
      const cells = row.cells
        .map((c, i) => {
          const [l, t, rt, b] = c.body.inset;
          const paras = c.body.paras.map((p, j) => paragraph(look, links, c.body, p, j)).join("");
          // The line between two rows belongs to both cells and has to say the same in each.
          const above = r ? o.rows[r - 1]!.cells[i]?.borderBottom : undefined;
          return (
            `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${paras}</a:txBody>` +
            `<a:tcPr marL="${emu(l)}" marR="${emu(rt)}" marT="${emu(t)}" marB="${emu(b)}" anchor="${ANCHOR[c.body.valign]}">` +
            `${edge("lnL")}${edge("lnR")}${edge("lnT", above)}${edge("lnB", c.borderBottom)}${c.fill ? solid(look, c.fill) : "<a:noFill/>"}</a:tcPr></a:tc>`
          );
        })
        .join("");
      return `<a:tr h="${emu(row.h)}">${cells}</a:tr>`;
    })
    .join("");
  const header = o.rows[0]?.header ? ' firstRow="1"' : "";
  return (
    `<p:graphicFrame><p:nvGraphicFramePr>${named(id, o.id, o.alt)}<p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr>` +
    `${xfrm(boundsOf(o), "", "p:xfrm")}<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr${header}/><a:tblGrid>${grid}</a:tblGrid>${rows}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`
  );
}

/** A picture, left out when the file does not carry its bytes. */
function pictureXml(links: Links, o: PictureObj, id: number): string {
  const rel = links.picture(o.src);
  if (!rel) return "";
  return (
    `<p:pic><p:nvPicPr>${named(id, o.id, o.alt)}<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>` +
    `<p:blipFill><a:blip r:embed="${rel}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
    `<p:spPr>${xfrm(o)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`
  );
}

/**
 * The shape tree of a slide or layout, in drawing order. `placeholder` writes a text that fills a placeholder; `extra`
 * is XML that follows the objects (a layout's placeholders).
 */
export function shapeTree(look: Look, links: Links, objects: Obj[], placeholder: (o: TextObj, id: number) => string, extra = ""): string {
  // Numbered first: a connector names the shapes it is glued to, wherever they stand.
  const ids = new Map<string, number>();
  const numbers = new Map<Obj, number>();
  let last = 1;
  const number = (list: Obj[]) => {
    for (const o of list) {
      numbers.set(o, ++last);
      ids.set(o.id, last);
      if (o.type === "group") number(o.children);
    }
  };
  number(objects);
  const write = (o: Obj): string => {
    const id = numbers.get(o)!;
    switch (o.type) {
      case "text":
        return o.placeholder ? placeholder(o, id) : shapeXml(look, links, o, id);
      case "shape":
        return shapeXml(look, links, o, id);
      case "line":
      case "connector":
        return lineXml(look, o, id, ids);
      case "table":
        return tableXml(look, links, o, id);
      case "picture":
        return pictureXml(links, o, id);
      case "group": {
        if (!o.children.length) return "";
        const b = boundsOf(o);
        // A group of one flat line has no height: a group's own size may not be nothing.
        const x = emu(b.x), y = emu(b.y), cx = Math.max(1, emu(b.w)), cy = Math.max(1, emu(b.h));
        return (
          `<p:grpSp><p:nvGrpSpPr>${named(id, o.id, o.alt)}<p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
          `<p:grpSpPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/><a:chOff x="${x}" y="${y}"/><a:chExt cx="${cx}" cy="${cy}"/></a:xfrm></p:grpSpPr>${o.children.map(write).join("")}</p:grpSp>`
        );
      }
    }
  };
  return (
    `<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>` +
    `<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>` +
    `${objects.map(write).join("")}${extra}</p:spTree>`
  );
}
