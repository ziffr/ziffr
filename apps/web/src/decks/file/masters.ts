// The theme, slide master, layouts and placeholders of a deck's PowerPoint file (spec 0069; GLOSSARY: Theme, Deck
// Design, Slide). The Theme's colours and fonts go into the file's theme; headline, source line and page number are
// placeholders of the master; and a layout or slide says only what differs from the one above it, so that a change to
// the master in PowerPoint reaches the slides. Pure.
import type { DeckLook, SlideDrawing } from "@ziffr/core/deck-drawing/draw-deck";
import { DECK_FONT_FAMILIES } from "@ziffr/core/deck-drawing/fonts";
import type { Obj, Para, Run, TextObj } from "@ziffr/core/deck-drawing/objects";
import { align, bodyProperties, bulletFont, color, hex, lines, lineSpacing, shapeTree, styleOf, xfrm, type Look, type RunStyle } from "./elements";
import { emu, esc, hundredths, NS, XML, type Links } from "./xml";

type Kind = NonNullable<TextObj["placeholder"]>;

const KINDS: Kind[] = ["title", "source", "number"];

const PLACEHOLDERS: Record<Kind, { ph: string; name: string; sample: string }> = {
  title: { ph: '<p:ph type="title"/>', name: "Headline", sample: "A headline that states the conclusion, on at most two lines" },
  source: { ph: '<p:ph type="ftr" sz="quarter" idx="11"/>', name: "Source", sample: "Source" },
  number: { ph: '<p:ph type="sldNum" sz="quarter" idx="12"/>', name: "Page number", sample: "" },
};

/** The theme part: the deck's colours in PowerPoint's places and its two fonts. Without colours for links, they take
 * two of the accents. */
export function themeXml(deck: Pick<DeckLook, "slots" | "fonts">, links?: { hlink: string; folHlink: string }, name = "Ziffr"): string {
  const s = deck.slots;
  const rgb = (tag: string, value: string) => `<a:${tag}><a:srgbClr val="${hex(value)}"/></a:${tag}>`;
  const face = (family: string) => `<a:latin typeface="${esc(family)}"/><a:ea typeface=""/><a:cs typeface=""/>`;
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>';
  const line = (width: number) => `<a:ln w="${width}">${fill}<a:prstDash val="solid"/></a:ln>`;
  const effect = "<a:effectStyle><a:effectLst/></a:effectStyle>";
  const accents = (["accent1", "accent2", "accent3", "accent4", "accent5", "accent6"] as const).map((a) => rgb(a, s[a])).join("");
  return (
    `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="${name}"><a:themeElements>` +
    `<a:clrScheme name="${name}">${rgb("dk1", s.dk1)}${rgb("lt1", s.lt1)}${rgb("dk2", s.dk2)}${rgb("lt2", s.lt2)}${accents}${rgb("hlink", links?.hlink ?? s.accent1)}${rgb("folHlink", links?.folHlink ?? s.accent5)}</a:clrScheme>` +
    `<a:fontScheme name="${name}"><a:majorFont>${face(DECK_FONT_FAMILIES[deck.fonts.head].family)}</a:majorFont><a:minorFont>${face(DECK_FONT_FAMILIES[deck.fonts.body].family)}</a:minorFont></a:fontScheme>` +
    `<a:fmtScheme name="Plain"><a:fillStyleLst>${fill}${fill}${fill}</a:fillStyleLst><a:lnStyleLst>${line(9525)}${line(19050)}${line(28575)}</a:lnStyleLst>` +
    `<a:effectStyleLst>${effect}${effect}${effect}</a:effectStyleLst><a:bgFillStyleLst>${fill}${fill}${fill}</a:bgFillStyleLst></a:fmtScheme>` +
    `</a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`
  );
}

/** What a placeholder says about its words as a whole. */
type Style = RunStyle & { line: number; align: string };

const styled = (o: TextObj): Style => ({ ...styleOf(o.body, { runs: [] }), line: o.body.line, align: align(o.body) });

const typeface = (face: "head" | "body") => {
  const f = face === "head" ? "+mj" : "+mn";
  return `<a:latin typeface="${f}-lt"/><a:ea typeface="${f}-ea"/><a:cs typeface="${f}-cs"/>`;
};

const NO_BULLET = ' marL="0" indent="0"';

function level(look: Look, s: Style, bullet = "<a:buNone/>", margin = NO_BULLET): string {
  return (
    `<a:lvl1pPr${margin} algn="${s.align}">${lineSpacing(look, s.size, s.line)}<a:spcBef><a:spcPts val="0"/></a:spcBef><a:spcAft><a:spcPts val="0"/></a:spcAft>${bullet}` +
    `<a:defRPr sz="${hundredths(s.size)}" b="${s.bold ? 1 : 0}" kern="100"><a:solidFill>${color(look, s.color)}</a:solidFill>${typeface(s.face)}</a:defRPr></a:lvl1pPr>`
  );
}

const field = (properties: string, words: string) =>
  `<a:fld id="{B6F15528-21DE-4FAA-801E-634DDDAF4B2B}" type="slidenum">${properties}<a:t>${esc(words)}</a:t></a:fld>`;

const sample = (kind: Kind) => {
  const properties = '<a:rPr lang="en-GB" dirty="0"/>';
  const words = kind === "number" ? field(properties, "‹#›") : `<a:r>${properties}<a:t>${PLACEHOLDERS[kind].sample}</a:t></a:r>`;
  return `<a:p>${words}<a:endParaRPr lang="en-GB" dirty="0"/></a:p>`;
};

const placeholderShape = (kind: Kind, id: number, spPr: string, text: string) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${PLACEHOLDERS[kind].name}"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr>${PLACEHOLDERS[kind].ph}</p:nvPr></p:nvSpPr>` +
  `<p:spPr>${spPr}</p:spPr><p:txBody>${text}</p:txBody></p:sp>`;

const moved = (a: TextObj, b: TextObj) => xfrm(a) !== xfrm(b);

/** The placeholders a set of slides fills: of each kind, the first. */
export type Placeholders = Partial<Record<Kind, TextObj>>;

/** The first object filling each placeholder in the slides given, in their order. */
export function placeholdersOf(slides: SlideDrawing[]): Placeholders {
  const found: Placeholders = {};
  const walk = (objects: Obj[]) => {
    for (const o of objects) {
      if (o.type === "group") walk(o.children);
      if (o.type === "text" && o.placeholder) found[o.placeholder] ??= o;
    }
  };
  for (const slide of slides) walk(slide.objects);
  return found;
}

/** What the master's placeholders look like: as on the slides of the usual form, and for a kind they lack as elsewhere. */
export function masterPlaceholders(slides: SlideDrawing[]): Placeholders {
  return placeholdersOf(["full", "wide", "cover"].flatMap((form) => slides.filter((s) => s.form === form)));
}

const BODY: Style = { size: 14, line: 1.4, color: "ink", bold: false, face: "body", align: "l" };

/** The slide master. `layoutIds` is the package's own list of its layouts. */
export function masterXml(look: Look, defaults: Placeholders, layoutIds: string): string {
  const shapes = KINDS.flatMap((kind) => (defaults[kind] ? [{ kind, o: defaults[kind] }] : []))
    .map(({ kind, o }, i) => {
      const text = `${bodyProperties(o.body)}<a:lstStyle>${level(look, styled(o))}</a:lstStyle>${sample(kind)}`;
      return placeholderShape(kind, i + 2, `${xfrm(o)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>`, text);
    })
    .join("");
  const bullets = level(look, BODY, `${bulletFont(look)}<a:buChar char="•"/>`, ` marL="${emu(18)}" indent="${-emu(16)}"`);
  const title = level(look, defaults.title ? styled(defaults.title) : { ...BODY, size: 26, face: "head", bold: true });
  return (
    `${XML}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill>${color(look, "surface")}</a:solidFill><a:effectLst/></p:bgPr></p:bg><p:spTree>` +
    `<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shapes}</p:spTree></p:cSld>` +
    `<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>` +
    `${layoutIds}<p:txStyles><p:titleStyle>${title}</p:titleStyle><p:bodyStyle>${bullets}</p:bodyStyle><p:otherStyle>${level(look, BODY)}</p:otherStyle></p:txStyles></p:sldMaster>`
  );
}

/** A slide layout: the panel, rule and logo of one form of the Deck Design, and its placeholders. */
export function layoutXml(
  look: Look,
  links: Links,
  layout: { name: string; type: "title" | "obj" | "titleOnly" | "blank"; objects: Obj[]; placeholders: Placeholders },
  defaults: Placeholders,
): string {
  const own = KINDS.flatMap((kind) => (layout.placeholders[kind] ? [{ kind, o: layout.placeholders[kind] }] : []))
    .map(({ kind, o }, i) => {
      const base = defaults[kind] ?? o;
      const reframed = bodyProperties(o.body) !== bodyProperties(base.body);
      const restyled = JSON.stringify(styled(o)) !== JSON.stringify(styled(base));
      const text = `${reframed ? bodyProperties(o.body) : "<a:bodyPr/>"}<a:lstStyle>${restyled ? level(look, styled(o)) : ""}</a:lstStyle>${sample(kind)}`;
      // Numbered far from the layout's own shapes, so no two share an id.
      return placeholderShape(kind, 1000 + i, moved(o, base) ? xfrm(o) : "", text);
    })
    .join("");
  const tree = shapeTree(look, links, layout.objects, () => "", own);
  return `${XML}<p:sldLayout ${NS} type="${layout.type}" preserve="1" userDrawn="1"><p:cSld name="${esc(layout.name)}">${tree}</p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
}

/** The words of one paragraph of a slide's placeholder, saying only what differs from the layout's. */
function paragraph(look: Look, o: TextObj, layout: Style, para: Para, index: number, number: number | null): string {
  const size = para.size ?? o.body.size;
  const line = para.line ?? o.body.line;
  const before = index ? (para.spaceBefore ?? 0) : 0;
  const after = index < o.body.paras.length - 1 ? (para.spaceAfter ?? 0) : 0;
  const algn = align(o.body) === layout.align ? "" : ` algn="${align(o.body)}"`;
  const spacing =
    // Compared as written: Google Slides' spacing is a share, which a smaller size does not change.
    (lineSpacing(look, size, line) === lineSpacing(look, layout.size, layout.line) ? "" : lineSpacing(look, size, line)) +
    (before ? `<a:spcBef><a:spcPts val="${hundredths(before)}"/></a:spcBef>` : "") +
    (after ? `<a:spcAft><a:spcPts val="${hundredths(after)}"/></a:spcAft>` : "");
  const properties = (run?: Run, tag = "a:rPr") => {
    const s = styleOf(o.body, para, run);
    const attributes =
      (s.size === layout.size ? "" : ` sz="${hundredths(s.size)}"`) +
      (s.bold === layout.bold ? "" : ` b="${s.bold ? 1 : 0}"`) +
      (s.caps ? ' cap="all"' : "") +
      (s.track ? ` spc="${hundredths(s.track * s.size)}"` : "");
    const inner = (s.color === layout.color ? "" : `<a:solidFill>${color(look, s.color)}</a:solidFill>`) + (s.face === layout.face ? "" : typeface(s.face));
    return `<${tag} lang="en-GB"${attributes} dirty="0">${inner}</${tag}>`;
  };
  const words = para.runs
    .map((r) => {
      // The file's own page number where it would say what the drawing says; else the words.
      if (number !== null && r.t === String(number)) return field(properties(r), r.t);
      return lines(r.t, properties(r), properties(r));
    })
    .join("");
  // The end mark keeps the size, so an emptied placeholder does not jump.
  return `<a:p>${algn || spacing ? `<a:pPr${algn}>${spacing}</a:pPr>` : ""}${words}${properties(undefined, "a:endParaRPr")}</a:p>`;
}

/**
 * A slide's placeholder: its words, and its place and look only where they differ from the layout's. `number` is what
 * the file's own page number field would show on this slide, or null where numbers are written as words.
 */
export function slidePlaceholder(look: Look, o: TextObj, id: number, layout: TextObj, number: number | null): string {
  const kind = o.placeholder!;
  const style = styled(layout);
  const body = bodyProperties(o.body) === bodyProperties(layout.body) ? "<a:bodyPr/>" : bodyProperties(o.body);
  const paras = o.body.paras.map((p, i) => paragraph(look, o, style, p, i, kind === "number" ? number : null)).join("");
  return placeholderShape(kind, id, moved(o, layout) ? xfrm(o) : "", `${body}<a:lstStyle/>${paras}`);
}
