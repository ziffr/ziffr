// A deck's .pptx download (spec 0069; GLOSSARY: Deck, Slide): what the file holds, and what it must never hold.
// With ZIFFR_PPTX_OUT set it also writes the sample files there, which CI then validates.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";

import type { SlideDrawing } from "@ziffr/core/deck-drawing/draw-deck";
import type { ReadDeck } from "@ziffr/core/deck-read";
import type { Theme } from "@ziffr/core/types";

import { DECK, THEMES } from "../slides/check/samples";
import { drawMadeDeck } from "../slides/made-drawing";
import { sampleDrawing, sampleInput, SAMPLE_SLIDES } from "./check/sample-deck";
import { sampleFiles, standInLogo } from "./check/sample-files";
import { plainLayout } from "./plain";
import { writeDeckFile, type DeckFileKind } from "./write-deck-file";
import { clean, esc, partLinks } from "./xml";

const KINDS: DeckFileKind[] = ["powerpoint", "google"];
const png = async (_src: string, width: number, height: number) => standInLogo(width, height);

const open = (bytes: Uint8Array) => Object.fromEntries(Object.entries(unzipSync(bytes)).map(([name, part]) => [name, strFromU8(part)]));
const xmlParts = (files: Record<string, string>) => Object.entries(files).filter(([name]) => /\.(xml|rels)$/.test(name));

/** The first thing that keeps a part from being well-formed XML, or null. */
function fault(xml: string): string | null {
  // Characters XML forbids, even escaped.
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F�￾￿]/.test(xml)) return "a forbidden character";
  const open: string[] = [];
  let at = 0;
  const text = (words: string) => (/[<>]|&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(words) ? words.slice(0, 80) : null);
  for (const tag of xml.matchAll(/<\?[\s\S]*?\?>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/g)) {
    const between = text(xml.slice(at, tag.index));
    if (between !== null) return `text: ${between}`;
    at = tag.index + tag[0].length;
    if (!tag[2]) continue;
    for (const value of tag[3]!.matchAll(/=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      if (/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(value[1] ?? value[2]!)) return `an attribute of ${tag[2]}`;
    }
    if (tag[1]) {
      if (open.pop() !== tag[2]) return `an end of ${tag[2]} that nothing opened`;
    } else if (!tag[4]) open.push(tag[2]);
  }
  return text(xml.slice(at)) ?? (open.length ? `${open.at(-1)} left open` : null);
}

const external = (files: Record<string, string>) =>
  Object.entries(files)
    .filter(([name]) => name.endsWith(".rels"))
    .flatMap(([, xml]) => [...xml.matchAll(/<Relationship [^>]*>/g)].map((m) => m[0]))
    .filter((r) => r.includes('TargetMode="External"'))
    .map((r) => /Target="([^"]*)"/.exec(r)![1]!);

describe("a deck's PowerPoint file", () => {
  it.runIf(process.env.ZIFFR_PPTX_OUT)("writes the sample files", async () => {
    const out = resolve(process.env.ZIFFR_PPTX_OUT!);
    mkdirSync(out, { recursive: true });
    for (const file of await sampleFiles()) writeFileSync(join(out, file.name), file.bytes);
  }, 60_000);

  it.each(KINDS)("writes every slide natively for %s", async (kind) => {
    const drawing = sampleDrawing("band", kind);
    const files = open(await writeDeckFile(drawing, { kind, title: "Review", address: DECK.address, png }));
    for (const [name, xml] of xmlParts(files)) expect(fault(xml), name).toBeNull();
    const slides = drawing.slides.map((_, i) => files[`ppt/slides/slide${i + 1}.xml`]!);
    expect(files[`ppt/slides/slide${drawing.slides.length + 1}.xml`]).toBeUndefined();
    drawing.slides.forEach((slide, i) => {
      if (slide.objects.some((o) => o.type === "text" && o.placeholder === "title")) expect(slides[i], slide.type).toContain('<p:ph type="title"/>');
    });
    const all = slides.join("");
    for (const native of ["<p:grpSp>", "<a:tbl>", "<a:stCxn "]) expect(all).toContain(native);
    // Theme colours and fonts, so a change of the file's theme reaches the slides.
    expect(all).toContain("<a:schemeClr ");
    expect(all).not.toMatch(/<a:latin typeface="(?!\+m[jn]-lt)/);
    expect(files["ppt/theme/theme1.xml"]).toContain(kind === "powerpoint" ? 'typeface="Arial"' : 'name="Ziffr"');
    expect(Object.keys(files).some((f) => f.startsWith("ppt/media/ziffr"))).toBe(true);
    // No part is listed that does not exist, and nothing points at a part that does not.
    for (const m of files["[Content_Types].xml"]!.matchAll(/PartName="\/([^"]+)"/g)) expect(files[m[1]!], m[1]).toBeDefined();
    for (const [name, xml] of Object.entries(files).filter(([n]) => n.endsWith(".rels"))) {
      const from = new URL(name.replace(/_rels\/([^/]*)\.rels$/, "$1"), "file:///");
      for (const r of xml.matchAll(/<Relationship [^>]*>/g)) {
        if (r[0].includes('TargetMode="External"')) continue;
        const target = new URL(/Target="([^"]*)"/.exec(r[0])![1]!, from).pathname.slice(1);
        expect(files[target], `${name} -> ${target}`).toBeDefined();
      }
    }
  });

  it("says line spacing and bullet fonts the way Google Slides reads them", async () => {
    const files = open(await writeDeckFile(sampleDrawing("column", "google"), { kind: "google", title: "Review", png }));
    const all = xmlParts(files).filter(([n]) => /ppt\/(slides|slideLayouts|slideMasters)\//.test(n)).map(([, x]) => x).join("");
    expect(all).toContain("<a:spcPct ");
    expect(all).not.toContain("<a:lnSpc><a:spcPts ");
    expect(all).not.toContain("<a:buFontTx/>");
    expect(files["ppt/presentation.xml"]).not.toContain("firstSlideNum");
  });

  it("writes the slides of a Dashboard's Sections, the Summary first", async () => {
    const card = (x: number, y: number, w: number, metrics: number[], form: string) => ({ x, y, w, h: form === "table" ? 6 : 4, metrics, form });
    const section = (name: string, metrics: number[], cards: object[]) => ({ ...SAMPLE_SLIDES[0]!, type: "section", metrics, options: { name, line: { show: "problems" }, cards } });
    const slides = [
      { ...SAMPLE_SLIDES[0]!, type: "section-summary", metrics: [], options: {} },
      section("Money", [1, 3, 4], [card(0, 0, 4, [1], "number"), card(4, 0, 8, [3], "chart"), card(0, 4, 12, [1, 3, 4], "table")]),
      section("Customers", [5], [card(0, 0, 6, [5], "number")]),
    ];
    const drawing = sampleDrawing("band", "powerpoint", "ziffr-light", { slides });
    const files = open(await writeDeckFile(drawing, { kind: "powerpoint", title: "Review", png }));
    for (const [name, xml] of xmlParts(files)) expect(fault(xml), name).toBeNull();
    const words = drawing.slides.map((_, i) => files[`ppt/slides/slide${i + 1}.xml`]!);
    expect(words[0]).toContain("Money");
    expect(words[0]).toContain("Customers");
    expect(words.join("")).toContain("Cost of sales");
    expect(words.join("")).toContain("<a:tbl>");
    // A chart or table stands in a thin rounded frame, a number card stays a tinted box; a chart's footer says the change.
    expect(words.join("")).toContain('<a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj"');
    expect(words.join("")).toContain("vs prev. ");
  });

  it("links only to this Ziffr's own pages", async () => {
    const drawing = sampleDrawing("band", "powerpoint");
    const hrefs = ["https://evil.example.net/x", "javascript:alert(1)", "https://ziffr.example.com.evil.example.net/x", "https://ziffr.example.com@evil.example.net/x", "file:///etc/passwd", `${DECK.address}/metrics/m1`];
    const texts = drawing.slides[1]!.objects.flatMap(function find(o): { runs: { t: string; href?: string }[] }[] {
      return o.type === "group" ? o.children.flatMap(find) : o.type === "text" ? o.body.paras : [];
    });
    texts[0]!.runs.push(...hrefs.map((href) => ({ t: "link", href })));
    const own = external(open(await writeDeckFile(drawing, { kind: "powerpoint", title: "Review", address: DECK.address, png })));
    expect(own).toContain(`${DECK.address}/metrics/m1`);
    for (const target of own) expect(target.startsWith(`${DECK.address}/`), target).toBe(true);
    expect(external(open(await writeDeckFile(drawing, { kind: "powerpoint", title: "Review", png })))).toEqual([]);
    expect(partLinks("javascript:alert(1)", new Map()).link("javascript:alert(1)/x")).toBeNull();
  });

  it.each(KINDS)("keeps hostile words as words in the %s file", async (kind) => {
    // Markup, entities, replacement patterns, characters XML forbids and half of a surrogate pair.
    const hostile = (n: string) => `${n} "><a:hlinkClick r:id="rId1"/></a:t><script>&amp; ]]> $& $' \u0000\u0008\u001F￾\uD800 end`;
    const input = sampleInput("band", kind);
    const data = structuredClone(input.data);
    for (const m of data.metrics) Object.assign(m, { name: hostile("NAME"), unit: '<u>&"', description: hostile("MEANING") });
    for (const month of Object.values(data.breakdowns[1]!)) month[0]!.label = hostile("LABEL");
    const theme = { ...input.theme, slides: { ...input.theme.slides, footer: hostile("THEMEFOOTER") } };
    const slides = SAMPLE_SLIDES.map((s) => ({
      ...s,
      headline: s.type === "cover" || s.type === "about" ? s.headline : hostile("HEADLINE"),
      answers: s.answers?.map(() => ({ question: hostile("QUESTION"), text: hostile("ANSWER"), writtenOn: "2026-09-01" })),
    }));
    const drawing = sampleDrawing("band", kind, "ziffr-light", { name: hostile("DECK"), footer: hostile("FOOTER"), data, theme, slides });
    const files = open(await writeDeckFile(drawing, { kind, title: hostile("TITLE"), address: DECK.address, png }));
    for (const [name, xml] of xmlParts(files)) {
      expect(fault(xml), name).toBeNull();
      expect(xml, name).not.toContain("<script");
      expect(xml, name).not.toContain('<a:hlinkClick r:id="rId1"/>');
    }
    const all = Object.values(files).join("");
    expect(all).toContain("&lt;script&gt;&amp;amp; ]]&gt; $&amp; $&apos;");
    for (const target of external(files)) expect(target.startsWith(`${DECK.address}/`), target).toBe(true);
  });

  it("drops the characters XML forbids and keeps the rest", () => {
    expect(clean("a\u0000b\u000Bc￿d\uD800e\uDC00f\t\n\r😀")).toBe("abcdef\t\n\r😀");
    expect(esc(`<a b="c" d='e'>&`)).toBe("&lt;a b=&quot;c&quot; d=&apos;e&apos;&gt;&amp;");
  });

  it.each(["band", "column", "column-right", "takeaway-bar", "editorial", "open", "big-number", "compact"] as const)("makes a plain file with no colour, font, logo or Theme words of its own (%s)", async (design) => {
    const input = sampleInput(design, "powerpoint");
    // A Theme with colours, fonts, a logo and footer words, drawn the way the download draws it.
    const theme: Theme = { id: 1, owner_id: "", name: "Paris", ...THEMES.paris!, is_default: true, updated_at: "" };
    theme.slides = { ...theme.slides, logo: input.theme.slides.logo, footer: "Words of the Theme" };
    const read = (footer: string | null) =>
      ({
        deck: { id: 1, name: "Review", role: "viewer", themeId: null, footer, description: { format: "ziffr.deck/1", design, emphasis: "strong", slides: SAMPLE_SLIDES } },
        data: { ...input.data, themes: [theme] },
        leftOut: 0,
      }) as unknown as ReadDeck;
    const tracked = new Set<string>();
    const file = async (footer: string | null, plain: boolean) => {
      const drawing = drawMadeDeck(read(footer), "2026-10-09", { fonts: "office", address: DECK.address, plain })!;
      for (const o of drawing.slides.flatMap((s) => s.objects))
        if ("role" in o && o.role === "tracker") JSON.stringify(o, (key, value) => (key === "t" && tracked.add(value as string), value));
      return open(await writeDeckFile(drawing, { kind: plain ? "plain" : "powerpoint", title: "Review", address: DECK.address, png }));
    };
    const files = await file(null, true);
    for (const [name, xml] of xmlParts(files)) {
      expect(fault(xml), name).toBeNull();
      // The one exception: theme parts are where colours and fonts are said. The notes master has one of its own.
      if (name.startsWith("ppt/theme/")) continue;
      expect(xml, name).not.toMatch(/<a:(srgbClr|scrgbClr|hslClr|sysClr|prstClr)\b/);
      expect(xml, name).not.toMatch(/<a:(latin|ea|cs|sym|buFont) typeface="(?!\+m[jn]-|")/);
      expect(xml, name).not.toMatch(/<(p:pic|a:blip)\b/);
    }
    expect(Object.keys(files).filter((f) => f.startsWith("ppt/media/"))).toEqual([]);
    // Office's neutral theme, in a font every computer has.
    expect(files["ppt/theme/theme1.xml"]).toContain('<a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>');
    expect([...files["ppt/theme/theme1.xml"]!.matchAll(/<a:latin typeface="([^"]*)"/g)].map((m) => m[1])).toEqual(["Arial", "Arial"]);
    const of = (parts: Record<string, string>, folder: string) =>
      Object.entries(parts).filter(([n]) => new RegExp(`ppt/${folder}s/${folder}\\d+\\.xml$`).test(n));
    const layouts = of(files, "slideLayout").map(([, x]) => /type="(\w+)"[^>]*><p:cSld name="([^"]*)"/.exec(x)!.slice(1).join(" "));
    // The big number design keeps its left column on the slides that have a figure.
    const columned = design === "big-number" ? ["titleOnly Title Only, side column"] : [];
    expect(layouts.sort()).toEqual(["blank Blank", "title Title Slide", "titleOnly Title Only", ...columned]);
    // The two forms of a column design never share a layout.
    expect(plainLayout({ form: "full" } as SlideDrawing, design).name).toBe(design === "band" || design === "editorial" || design === "open" ? "Title Only" : design === "takeaway-bar" ? "Title Only, bottom bar" : design === "compact" ? "Title Only, so-what below" : "Title Only, side column");
    const slides = of(files, "slide").map(([, x]) => x);
    expect(slides.every((x) => x.includes('<p:ph type="title"/>'))).toBe(true);
    expect(slides.join("")).toContain('type="slidenum"');
    // The same slides, words and links as the other download, but for the Theme's footer words.
    const themed = await file(null, false);
    expect(Object.keys(themed).filter((f) => f.startsWith("ppt/media/"))).toHaveLength(1);
    expect(Object.values(themed).join("")).toContain("Words of the Theme");
    expect(Object.values(files).join("")).not.toContain("Words of the Theme");
    expect(external(files)).toEqual(external(themed));
    // Another font breaks the lines elsewhere: the words are compared, not the lines. The section tracker is left out,
    // as another font cuts its long words elsewhere too.
    const words = (parts: Record<string, string>) =>
      of(parts, "slide").map(([n, x]) => [n, [...x.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => m[1]).filter((t) => !tracked.has(t!)).join(" ").replace(/\s+/g, " ")]);
    const own = await file("Own words of the deck", true);
    expect(words(own)).toEqual(words(await file("Own words of the deck", false)));
    expect(Object.values(own).join("")).toContain("Own words of the deck");
  });

  it.each(["band", "column", "column-right", "takeaway-bar", "editorial", "open", "big-number", "compact"] as const)("draws every layout of a %s deck differently when it is quiet", async (design) => {
    const layouts = async (emphasis: "strong" | "quiet") =>
      Object.entries(open(await writeDeckFile(sampleDrawing(design, "powerpoint", "ziffr-light", { emphasis }), { kind: "powerpoint", title: "Review", png })))
        // The Blank layout PowerPoint expects carries nothing of a design.
        .filter(([name, xml]) => /ppt\/slideLayouts\/slideLayout\d+\.xml$/.test(name) && !xml.includes('name="Blank"'));
    const [strong, quiet] = [await layouts("strong"), new Map(await layouts("quiet"))];
    expect(strong.length).toBeGreaterThan(1);
    // The Design panel stands on every layout, so every slide follows the setting.
    for (const [name, xml] of strong) expect(quiet.get(name), name).not.toBe(xml);
  });

  it("holds nothing of a hidden slide, not in any part", async () => {
    const theme: Theme = { id: 1, owner_id: "", name: "Light", ...THEMES["ziffr-light"]!, is_default: true, updated_at: "" };
    const plain = structuredClone(sampleInput("band", "powerpoint").data);
    const shown = SAMPLE_SLIDES.slice(0, 3).map((s) => ({ ...s, hidden: false, answers: [] }));
    // A Metric only the hidden slides show, with words, a number and a later month found nowhere else.
    const data = structuredClone(plain);
    data.metrics.unshift({ ...data.metrics[0]!, id: 99, slug: "m99", name: "Secretmetric", description: "Secretmeaning", unit: "Secretunit" });
    data.series.m99 = [...data.series.m1!.map((p) => ({ ...p, value: 7777.7 })), { ...data.series.m1![0]!, period: "2031-12-01", value: 7777.7 }];
    const secret = (hidden: boolean) => [
      { id: "sl_secret", type: "chart", metrics: [99], options: { periods: 12 }, headline: "Secretheadline", hidden, answers: [] },
      { id: "sl_secret2", type: "questions", metrics: [99], options: {}, headline: null, hidden, answers: [{ question: "Secretquestion", text: "Secretanswer", writtenOn: "2026-09-01" }] },
    ];
    const file = async (sent: unknown[], numbers: typeof data) => {
      const read = {
        deck: { id: 1, name: "Review", role: "editor", themeId: null, footer: null, description: { format: "ziffr.deck/1", design: "band", emphasis: "strong", slides: sent } },
        data: { ...numbers, themes: [theme] },
        leftOut: 0,
      } as unknown as ReadDeck;
      const drawing = drawMadeDeck(read, "2026-10-09", { address: DECK.address })!;
      return open(await writeDeckFile(drawing, { kind: "powerpoint", title: read.deck.name, address: DECK.address, png, now: new Date("2026-10-09T10:00:00Z") }));
    };
    const SECRET = /secret|7,777|7777\.7|2031|metrics\/m99/i;
    // Shown, the same slides are in the file: the search below would find them.
    expect(Object.values(await file([...shown, ...secret(false)], data)).join("")).toMatch(/Secretheadline[\s\S]*Secretanswer/);
    const files = await file([...shown, ...secret(true)], data);
    for (const [name, part] of Object.entries(files)) expect(`${name} ${part}`, name).not.toMatch(SECRET);
    // Not only no word of them: the file is the one the deck would make without those slides and their Metric.
    expect(files).toEqual(await file(shown, plain));
  });
});
