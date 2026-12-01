// The download of a deck Ziffr makes (spec 0069; GLOSSARY: Deck, Slide, Theme): the drawing written as a .pptx, in the
// browser, for PowerPoint or Keynote, or for Google Slides. PptxGenJS writes the package; the XML of the theme, the
// master, the layouts and every slide is Ziffr's own, so charts are groups of shapes, tables are tables and headlines
// sit in title placeholders. A plain file (./plain) is the same for the person's own template. Visibility: the file
// holds what the drawing holds and nothing else. The drawing is made from `readDeck`'s answer alone, so a hidden
// slide, or one the person may not see, is in no part of the file.
import type { DeckDrawing, SlideDrawing } from "@ziffr/core/deck-drawing/draw-deck";
import { DECK_FONT_FAMILIES } from "@ziffr/core/deck-drawing/fonts";
import { flatten, type PictureObj } from "@ziffr/core/deck-drawing/objects";
import { strFromU8, strToU8, unzipSync, zipSync, type Unzipped } from "fflate";
import { shapeTree, type Look } from "./elements";
import { layoutXml, masterPlaceholders, masterXml, placeholdersOf, slidePlaceholder, themeXml } from "./masters";
import { PLAIN_LINKS, PLAIN_SLOTS, plainLayout } from "./plain";
import { clean, esc, partLinks, XML } from "./xml";

/** Which program a file is for, or that it is for the person's own template. The drawing has to be made in that kind's
 * fonts: see `FONT_SET`. A plain file's drawing is also made without the Theme's logo and words: `plainTheme`. */
export type DeckFileKind = "powerpoint" | "google" | "plain";

/** The fonts the drawing of each kind is made in: any computer's for PowerPoint, Keynote and the plain file; for
 * Google Slides the Theme's, with the font a cut of Ziffr's own is made from in its place. */
export const FONT_SET = { powerpoint: "office", google: "google", plain: "office" } as const;

/** How a file is to be written. */
export type DeckFileOptions = {
  kind: DeckFileKind;
  /** The deck's name, written as the file's title. */
  title: string;
  /** The Installation's own address: the only one a link of the file may lead to. Without it the file has no links. */
  address?: string;
  /** Turns a picture a file cannot carry (SVG) into a PNG of the size given, or null to leave it out. */
  png?: (src: string, width: number, height: number) => Promise<Uint8Array | null>;
  /** When the file is made. */
  now?: Date;
};

const PICTURE = /^data:image\/(png|jpeg|svg\+xml);base64,([A-Za-z0-9+/]+={0,2})$/;

/** A picture's bytes as the file may carry them, told apart by how they begin and not by what they are called. */
function raster(bytes: Uint8Array): "png" | "jpeg" | null {
  if ([0x89, 0x50, 0x4e, 0x47].every((b, i) => bytes[i] === b)) return "png";
  return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? "jpeg" : null;
}

/** The bytes of every picture the drawing carries as data. Nothing is fetched. */
async function pictures(slides: SlideDrawing[], png: DeckFileOptions["png"]) {
  const wanted = new Map<string, PictureObj>();
  for (const slide of slides) {
    for (const o of flatten([...slide.layout.objects, ...slide.objects])) {
      // A picture used twice is taken at the larger of its sizes.
      if (o.type === "picture" && (wanted.get(o.src)?.w ?? 0) < o.w) wanted.set(o.src, o);
    }
  }
  const names = new Map<string, string>();
  const media: Unzipped = {};
  for (const [src, o] of wanted) {
    const found = PICTURE.exec(src);
    if (!found) continue;
    let bytes: Uint8Array | null;
    try {
      bytes = found[1] === "svg+xml" ? ((await png?.(src, o.w, o.h)) ?? null) : Uint8Array.from(atob(found[2]!), (c) => c.charCodeAt(0));
    } catch {
      // A picture that cannot be read is left out; the rest of the deck is not.
      bytes = null;
    }
    const type = bytes && raster(bytes);
    if (!bytes || !type) continue;
    const name = `ziffr${names.size + 1}.${type}`;
    names.set(src, name);
    // A copy: the package takes bytes in memory of their own, which what a caller hands in need not be.
    media[`ppt/media/${name}`] = new Uint8Array(bytes);
  }
  return { names, media };
}

/** The package PptxGenJS writes for these slides: a layout per form of the design and an empty slide on it for each. */
async function emptyPackage(slides: SlideDrawing[]): Promise<Unzipped> {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  // The deck's words are never given to the library: Ziffr writes them itself, escaped.
  pptx.author = "Ziffr";
  pptx.company = "";
  for (const name of new Set(slides.map((s) => s.layout.name))) pptx.defineSlideMaster({ title: name });
  for (const slide of slides) pptx.addSlide({ masterName: slide.layout.name });
  return unzipSync((await pptx.write({ outputType: "uint8array" })) as Uint8Array);
}

const order = (name: string) => Number(/(\d+)\.xml$/.exec(name)![1]);

const parts = (files: Unzipped, pattern: RegExp) =>
  Object.keys(files)
    .filter((f) => pattern.test(f))
    .sort((a, b) => order(a) - order(b));

const relationsOf = (part: string) => part.replace(/[^/]+$/, (name) => `_rels/${name}.rels`);

/** The description of the file: its title, and nothing about who asked for it. */
function core(title: string, now: Date): string {
  const at = now.toISOString().replace(/\.\d+Z$/, "Z");
  return (
    `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">` +
    `<dc:title>${esc([...clean(title)].slice(0, 200).join(""))}</dc:title><dc:creator>Ziffr</dc:creator><cp:lastModifiedBy>Ziffr</cp:lastModifiedBy><cp:revision>1</cp:revision>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${at}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${at}</dcterms:modified></cp:coreProperties>`
  );
}

/** Writes a drawn deck as a .pptx. */
export async function writeDeckFile(drawing: DeckDrawing, options: DeckFileOptions): Promise<Uint8Array> {
  if (!drawing.slides.length) throw new Error("A deck without slides makes no file.");
  const google = options.kind === "google";
  const plain = options.kind === "plain";
  // A plain file's layouts are called what PowerPoint's are.
  const slides = plain ? drawing.slides.map((s) => ({ ...s, layout: { ...s.layout, name: plainLayout(s, drawing.look.design).name } })) : drawing.slides;
  const slots = plain ? PLAIN_SLOTS : drawing.look.slots;
  const look: Look = { slots, emphasis: drawing.look.emphasis, google, plain, bodyFamily: DECK_FONT_FAMILIES[drawing.look.fonts.body].family };
  const { names, media } = await pictures(slides, options.png);
  const files = await emptyPackage(slides);

  const get = (part: string) => {
    const bytes = files[part];
    if (!bytes) throw new Error(`The package has no ${part}.`);
    return strFromU8(bytes);
  };
  const set = (part: string, xml: string) => {
    files[part] = strToU8(xml);
  };
  const write = (part: string, xml: string, relations: string) => {
    set(part, xml);
    if (relations) set(relationsOf(part), get(relationsOf(part)).replace("</Relationships>", () => `${relations}</Relationships>`));
  };

  set("ppt/theme/theme1.xml", plain ? themeXml({ slots, fonts: drawing.look.fonts }, PLAIN_LINKS, "Plain") : themeXml(drawing.look));
  // The library outlines the slide's picture on the notes page in a fixed black.
  const notesMaster = "ppt/notesMasters/notesMaster1.xml";
  if (plain && files[notesMaster]) set(notesMaster, get(notesMaster).replace('<a:prstClr val="black"/>', '<a:schemeClr val="tx1"/>'));

  const defaults = masterPlaceholders(slides);
  const master = "ppt/slideMasters/slideMaster1.xml";
  const layoutIds = /<p:sldLayoutIdLst>[\s\S]*?<\/p:sldLayoutIdLst>/.exec(get(master))?.[0];
  if (!layoutIds) throw new Error("The package's master names no layouts.");
  set(master, masterXml(look, defaults, layoutIds));

  const layouts = new Map<string, SlideDrawing[]>();
  for (const slide of slides) layouts.set(slide.layout.name, [...(layouts.get(slide.layout.name) ?? []), slide]);
  for (const part of parts(files, /^ppt\/slideLayouts\/slideLayout\d+\.xml$/)) {
    const name = /<p:cSld name="([^"]*)"/.exec(get(part))?.[1] ?? "";
    const using = layouts.get(name);
    const links = partLinks(options.address, names);
    // The library's own first layout has no slides; it stays, empty.
    const type = (s: SlideDrawing) => (plain ? plainLayout(s, drawing.look.design).type : s.form === "cover" ? ("title" as const) : ("obj" as const));
    const layout = using
      ? { name, type: type(using[0]!), objects: using[0]!.layout.objects, placeholders: placeholdersOf(using) }
      : { name: "Blank", type: plain ? ("blank" as const) : ("obj" as const), objects: [], placeholders: {} };
    const xml = layoutXml(look, links, layout, defaults);
    write(part, xml, links.relations());
  }

  const written = parts(files, /^ppt\/slides\/slide\d+\.xml$/);
  if (written.length !== slides.length) throw new Error(`The package has ${written.length} slides, not ${slides.length}.`);
  // The cover is not numbered: a file that starts at 0 numbers the first content slide 1, as the screen does.
  const first = slides[0]!.form === "cover" ? 0 : 1;
  written.forEach((part, i) => {
    const slide = slides[i]!;
    const links = partLinks(options.address, names);
    const onLayout = placeholdersOf(layouts.get(slide.layout.name)!);
    // Google Slides does not read where a file starts numbering, so its numbers are words.
    const number = google ? null : i + first;
    const tree = shapeTree(look, links, slide.objects, (o, id) => slidePlaceholder(look, o, id, onLayout[o.placeholder!]!, number));
    const xml = get(part)
      .replace(/<p:bg>[\s\S]*?<\/p:bg>/, "")
      .replace(/<p:spTree>[\s\S]*<\/p:spTree>/, () => tree);
    write(part, xml, links.relations());
  });

  let presentation = get("ppt/presentation.xml").replace(/<p:sldSz [^>]*\/>/, '<p:sldSz cx="12192000" cy="6858000"/>');
  // PptxGenJS puts the notes master's list after the slides'; PowerPoint wants it right after the masters'.
  const notes = /<p:notesMasterIdLst>[\s\S]*?<\/p:notesMasterIdLst>/.exec(presentation)?.[0];
  if (notes) presentation = presentation.replace(notes, "").replace("</p:sldMasterIdLst>", () => `</p:sldMasterIdLst>${notes}`);
  if (!google && first === 0) presentation = presentation.replace("<p:presentation ", '<p:presentation firstSlideNum="0" ');
  set("ppt/presentation.xml", presentation);

  Object.assign(files, media);
  set("docProps/core.xml", core(options.title, options.now ?? new Date()));
  // Folder entries are no parts of a package.
  for (const name of Object.keys(files)) if (name.endsWith("/")) delete files[name];
  // Every part the list of types names has to exist, and every picture's ending needs a type.
  let types = get("[Content_Types].xml").replace(/<Override [^>]*?PartName="\/([^"]+)"[^>]*\/>/g, (entry: string, part: string) => (files[part] ? entry : ""));
  for (const ending of ["png", "jpeg"]) {
    if (!types.includes(`Extension="${ending}"`)) types = types.replace("</Types>", `<Default Extension="${ending}" ContentType="image/${ending}"/></Types>`);
  }
  set("[Content_Types].xml", types);
  return zipSync(files, { level: 6 });
}
