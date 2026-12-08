// The browser check of the deck slides (spec 0069; GLOSSARY: Slide, Slide Type, Deck Design, Theme): every slide type in
// every design, both emphases, every check Theme, every Font Set and both drawings of fonts, drawn by the screen renderer in a headless
// Chromium and measured there (quality-check.ts). ZIFFR_SLIDE_PICTURES=<folder> also saves pictures of the slides.
// ZIFFR_SLIDES_PART=2/3 runs one part of the designs (apps/web/src/test/slides-part.ts), as CI does to check them side by side.
import { appendFileSync, readdirSync, readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { chromium, type Browser, type Page } from "@playwright/test";
import { build } from "esbuild";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { DECK_DESIGNS, type DeckDesignId } from "@ziffr/core/deck-drawing/designs";
import { drawDeck, type DeckDrawing, type DeckDrawingInput, type SlideDrawing } from "@ziffr/core/deck-drawing/draw-deck";
import { DECK_FONT_FAMILIES, type DeckFont } from "@ziffr/core/deck-drawing/fonts";
import { createMeasure } from "@ziffr/core/deck-drawing/measure";
import { createPen, TYPE_SCALE } from "@ziffr/core/deck-drawing/objects";
import { SLIDE_TYPES } from "@ziffr/core/deck-drawing/slides/index";
import { FONT_SETS, withFontSet } from "@ziffr/core/font-sets";

import { deckFontFaces } from "../../../../../../scripts/deck-fonts.mjs";
import { slideFontStack } from "../fonts";
import { SlideView } from "../slide-view";
import { inPart, slidesPart } from "../../../test/slides-part";
import type { CheckPlan } from "./quality-check";
import { CONTENT_TYPES, DECK, hardDeck, SAMPLES, slideOf, THEMES } from "./samples";
import { HARDEST, stressSamples } from "./stress";

const ROOT = fileURLToPath(new URL("../../../../../../", import.meta.url));
const PICTURES = process.env.ZIFFR_SLIDE_PICTURES;
const SHEET = process.env.ZIFFR_STRESS_SHEET;
const TYPES = { ...SLIDE_TYPES, ...CONTENT_TYPES };
const PART = slidesPart(process.env.ZIFFR_SLIDES_PART);
/** The designs of this part; all of them when the check runs whole. */
const DESIGNS = inPart(Object.keys(DECK_DESIGNS) as DeckDesignId[], PART);
/** What does not go design by design runs in the first part only. */
const FIRST = PART.part === 1;

let browser: Browser;
let page: Page;

/** The family the renderer asks for first. */
const familyOf = (font: DeckFont) => slideFontStack(font).split(",")[0]!.replaceAll('"', "");

beforeAll(async () => {
  const faces = await deckFontFaces((id: string) => familyOf(id as DeckFont));
  const check = await build({ entryPoints: [fileURLToPath(new URL("./quality-check.ts", import.meta.url))], bundle: true, write: false, format: "iife", globalName: "slideCheck" });
  // Without hinting, a Linux browser sets words at the widths their fonts give, as the others do.
  browser = await chromium.launch({ args: ["--font-render-hinting=none"] });
  page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>${faces.join("")}body{margin:0}</style><div id="root" style="width:1280px"></div>`);
  await page.addScriptTag({ content: check.outputFiles[0]!.text });
  // Every face loaded before anything is measured: a slide measured in a stand-in font would prove nothing.
  const loaded = await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())).then((all) => all.length));
  expect(loaded).toBe(faces.length);
});

afterAll(() => browser?.close());

/** Puts one drawn slide on the page, as the renderer writes it. */
async function show(slide: SlideDrawing, drawing: DeckDrawing) {
  await page.evaluate((html) => {
    document.getElementById("root")!.innerHTML = html;
    return document.fonts.ready.then(() => undefined);
  }, renderToStaticMarkup(createElement(SlideView, { slide, look: drawing.look })));
}

const planOf = (slide: SlideDrawing, drawing: DeckDrawing, input: DeckDrawingInput): CheckPlan => {
  const design = DECK_DESIGNS[drawing.look.design];
  const form = slide.form === "cover" ? null : design[slide.form];
  return {
    cover: !form,
    panel: form ? form.panel : design.cover.panel,
    places: form ? { title: form.title, tracker: form.tracker, page: input.theme.slides.show_slide_number } : undefined,
    regions: slide.regions,
    layout: slide.layout.objects.map((o) => o.id),
    scale: TYPE_SCALE,
  };
};

/** Shows a slide and gives what the check finds on it. */
async function faults(slide: SlideDrawing, drawing: DeckDrawing, input: DeckDrawingInput): Promise<string[]> {
  await show(slide, drawing);
  return page.evaluate((plan) => (window as unknown as { slideCheck: typeof import("./quality-check") }).slideCheck.checkSlide(document.querySelector<HTMLElement>("[data-canvas]")!, plan), planOf(slide, drawing, input));
}

/** The check on every slide of one deck, as "where: fault". */
async function deckFaults(where: string, input: DeckDrawingInput): Promise<string[]> {
  const drawing = drawDeck(input, TYPES);
  const found: string[] = [];
  for (const slide of drawing.slides) found.push(...(await faults(slide, drawing, input)).map((f) => `${where} ${slide.type}: ${f}`));
  return found;
}

const realistic = (design: DeckDesignId, theme: string, more: Partial<DeckDrawingInput> = {}): DeckDrawingInput => ({
  ...DECK,
  design,
  emphasis: "strong",
  theme: THEMES[theme]!,
  slides: [slideOf("cover"), ...Object.keys(CONTENT_TYPES).map((type) => slideOf(type))],
  ...more,
});

/** Every name written in the shipped Packs, the longest first. */
function packNames(): string[] {
  const names: string[] = [];
  const walk = (node: unknown) => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === "object") {
      for (const [key, value] of Object.entries(node)) {
        if (key === "name" && typeof value === "string") names.push(value);
        else walk(value);
      }
    }
  };
  const folder = path.join(ROOT, "packs");
  for (const file of readdirSync(folder).filter((f) => f.endsWith(".pack.json"))) walk(JSON.parse(readFileSync(path.join(folder, file), "utf8")));
  return [...new Set(names)].sort((a, b) => b.length - a.length);
}

describe("the deck slides in a browser", () => {
  it.runIf(FIRST)("have a sample of every slide type", () => {
    expect(Object.keys(SAMPLES).sort()).toEqual(Object.keys(SLIDE_TYPES).sort());
  });

  // Each sample as a deck of its own, with the data it reads.
  const sampleDecks = () => Object.entries(SAMPLES).flatMap(([type, list]) => list.map((s) => ({ slides: [...(s.before ?? []), slideOf(type, s.slide)], data: { ...DECK.data, ...s.data } })));

  it.each(DESIGNS)("pass the check in every Theme and font set, %s design", async (design) => {
    // The whole deck, then the samples.
    const samples = sampleDecks();
    const found: string[] = [];
    for (const theme of Object.keys(THEMES)) {
      for (const emphasis of ["strong", "quiet"] as const) {
        for (const fonts of ["theme", "office"] as const) {
          for (const [i, deck] of [{}, ...samples].entries()) {
            found.push(...(await deckFaults(`${design}/${theme}/${emphasis}/${fonts}/${i}`, realistic(design, theme, { emphasis, fonts, ...deck }))));
          }
        }
      }
    }
    expect(found.slice(0, 60)).toEqual([]);
  });

  // Each sample again, its Metrics named with the longest names of the shipped Packs. Not yet the gap table, whose
  // column headings take a second line under such names (#1366).
  it.each(DESIGNS)("pass the check with every sample under the longest names of the shipped Packs, %s design", async (design) => {
    const names = packNames();
    const found: string[] = [];
    for (const [i, deck] of sampleDecks().entries()) {
      if (deck.slides.some((s) => s.type === "gap-table")) continue;
      const metrics = (deck.data.metrics ?? []).map((m, j) => ({ ...m, name: names[j % names.length]! }));
      found.push(...(await deckFaults(`${design}/${i}`, realistic(design, "ziffr-light", { ...deck, data: { ...deck.data, metrics } }))));
    }
    expect(found.slice(0, 60)).toEqual([]);
  });

  it.each(DESIGNS)("pass the check with the longest names, an unbreakable word and no values, %s design", async (design) => {
    const hard = hardDeck(packNames());
    const found: string[] = [];
    for (const theme of Object.keys(THEMES)) {
      for (const fonts of ["theme", "office"] as const) {
        const input = realistic(design, theme, { ...hard, theme: { ...THEMES[theme]!, slides: { ...THEMES[theme]!.slides, footer: hard.footer } }, footer: hard.footer, fonts });
        found.push(...(await deckFaults(`${design}/${theme}/${fonts}`, input)));
      }
    }
    // A name made to be hard may break a line badly; nothing may be clipped, overlap or leave its place.
    expect(found.filter((f) => !f.includes("headline balance")).slice(0, 60)).toEqual([]);
  });

  // A deck in each Font Set (spec 0078), on the colours of one Theme with its logo and footer: the deck and the
  // samples, then the hard deck. A file's Arial and Georgia are checked with the Themes.
  it.each(DESIGNS)("pass the check in every Font Set, %s design", async (design) => {
    const light = THEMES["ziffr-light"]!;
    const hard = hardDeck(packNames());
    const found: string[] = [];
    for (const set of FONT_SETS) {
      const theme = { ...light, tokens: withFontSet(light.tokens, set.key, null) };
      for (const emphasis of ["strong", "quiet"] as const) {
        for (const [i, deck] of [{}, ...sampleDecks()].entries()) {
          found.push(...(await deckFaults(`${design}/${set.key}/${emphasis}/${i}`, realistic(design, "ziffr-light", { theme, emphasis, ...deck }))));
        }
      }
      const input = realistic(design, "ziffr-light", { ...hard, theme: { ...theme, slides: { ...theme.slides, footer: hard.footer } } });
      found.push(...(await deckFaults(`${design}/${set.key}/hard`, input)).filter((f) => !f.includes("headline balance")));
    }
    expect(found.slice(0, 60)).toEqual([]);
  });

  // Numbers very unlike the demo's (stress.ts), in a plain Theme and in one with wide fonts.
  it.each(DESIGNS)("pass the check with hard numbers, %s design", async (design) => {
    const found: string[] = [];
    for (const theme of ["ziffr-light", "mono"]) {
      for (const stress of stressSamples()) {
        const input = realistic(design, theme, { slides: [slideOf(stress.slide.type, stress.slide)], data: { ...DECK.data, ...stress.data } });
        // The headline says the figures; how its lines break is not what these try.
        found.push(...(await deckFaults(`${design}/${theme}/${stress.name}`, input)).filter((f) => !f.includes("headline balance")));
      }
    }
    if (process.env.ZIFFR_SLIDE_FAULTS) appendFileSync(process.env.ZIFFR_SLIDE_FAULTS, found.map((f) => `${f}\n`).join(""));
    expect(found.slice(0, 60)).toEqual([]);
  });

  it.runIf(FIRST)("catches planted faults", async () => {
    const input = realistic("band", "ziffr-light");
    const drawing = drawDeck(input, TYPES);
    const slide = drawing.slides[2]!;
    expect(await faults(slide, drawing, input)).toEqual([]);
    const pen = createPen();
    const planted = async (...objects: SlideDrawing["objects"]) => (await faults({ ...slide, objects: [...slide.objects, ...objects.map((o, i) => ({ ...o, id: `planted ${i}` }))] }, drawing, input)).join("\n");
    const body = slide.regions[0]!;
    const at = { x: body.x + 40, y: body.y + 100, w: 300, h: 20 };

    expect(await planted(pen.text(at, ["Planted words"]), pen.text({ ...at, x: at.x + 20 }, ["Other words on them"]))).toContain("words overlap");
    expect(await planted(pen.text({ x: 20, y: 400, w: 200, h: 20 }, ["Beside the page"]))).toContain("outside its region");
    expect(await planted(pen.text({ ...at, h: 20 }, ["Words that need far more room than the one line this box was given for them to stand in"]))).toContain("clipped");
    expect(await planted(pen.text(at, ["An odd size"], { size: 15 }))).toContain("type scale");
    expect(await planted(pen.text(at, ["Too pale to read"], { color: "neutral2" }))).toContain("contrast");
    expect(await planted(pen.line([at.x, at.y + 8], [at.x + 200, at.y + 8]), pen.text(at, ["Struck through"]))).toContain("line through words");

    // On a chart: a value far from its column, one left out though there is room, and a level line through words.
    const column = (x: number, words: string) => pen.rect({ x: at.x + x, y: at.y + 150, w: 30, h: 60 }, "accent", { alt: `Aug 26, Planted: ${words}` });
    const value = (x: number, y: number, words: string) => pen.text({ x: at.x + x - 10, y: at.y + y, w: 50, h: 18 }, [words], { size: 12, wrap: false });
    const chart = (...objects: SlideDrawing["objects"]) => planted(pen.group("Planted", "A planted chart", objects.map((o, i) => ({ ...o, id: `mark ${i}` }))));
    expect(await chart(column(0, "123"), value(0, 40, "123"))).toContain("value far from its mark");
    expect(await chart(column(0, "123"), column(100, "456"), value(0, 128, "123"))).toContain("latest value not written");
    expect(await chart(column(0, "123"), column(100, "456"), value(100, 128, "456"))).toContain("value dropped though there is room");
    expect(await chart(pen.rect({ x: at.x, y: at.y + 136, w: 100, h: 1 }, "ink"), value(0, 128, "Target"))).toContain("level line through words");

    const long = slide.objects.map((o) => (o.type === "text" && o.role === "title" ? { ...o, body: { ...o.body, paras: [{ runs: [{ t: "One line of the headline\nand a second line of it\nand a third one" }] }] } } : o));
    expect((await faults({ ...slide, objects: long }, drawing, input)).join("\n")).toContain("title: 3 lines");
    expect((await faults({ ...slide, objects: slide.objects.filter((o) => o.role !== "source") }, drawing, input)).join("\n")).toContain("source: missing");
  });

  it.runIf(FIRST)("measures words as the browser sets them", async () => {
    const sentences = ["Revenue reached 12.4 M€, 3 % above its target", "AVATAR Wave: Yo-yo fjord Ljubljana 0123456789", "ÄÖÜäöüß éàçñ Ωλ Привет −1.5 ✓ × → “quoted” …"];
    // Several sizes of the type scale, as a font with optical sizes is drawn differently in each; and a large one.
    const sizes = [11, 14, 18, 26, 56, 96, 100];
    for (const font of Object.keys(DECK_FONT_FAMILIES) as DeckFont[]) {
      const measure = createMeasure({ head: font, body: font });
      for (const bold of [false, true]) {
        const inBrowser = await page.evaluate(
          async ([family, weight, list, all]) => {
            const span = document.body.appendChild(document.createElement("span"));
            span.style.cssText = "position:absolute;left:0;top:0;white-space:pre;font-kerning:none;font-variant-ligatures:none;text-rendering:geometricPrecision";
            const widths: number[][] = [];
            for (const size of all) {
              span.style.font = `${weight} ${size}px "${family}"`;
              span.style.fontKerning = "none";
              const row: number[] = [];
              for (const sentence of list) {
                span.textContent = sentence;
                await document.fonts.ready;
                row.push(span.getBoundingClientRect().width);
              }
              widths.push(row);
            }
            span.remove();
            return widths;
          },
          [familyOf(font), bold ? 700 : 400, sentences, sizes] as const,
        );
        sizes.forEach((size, at) => sentences.forEach((sentence, i) => {
          const fromTable = measure.width(sentence, { size, bold });
          const found = inBrowser[at]![i]!;
          // A character the font lacks is measured generously (an em), never too narrow.
          const lacking = [...sentence].some((c) => measure.width(c, { size, bold }) === size);
          if (lacking) expect(fromTable, `${font} ${bold} ${size}: ${sentence}`).toBeGreaterThanOrEqual(found * 0.98);
          else expect(Math.abs(fromTable - found) / fromTable, `${font} ${bold} ${size}: ${sentence}`).toBeLessThan(0.002);
        }));
      }
    }
  });

  it.runIf(FIRST)("scales to the width it is given and breaks the same lines", async () => {
    const input = realistic("column", "paris");
    const drawing = drawDeck(input, TYPES);
    const slide = drawing.slides[1]!;
    const rows = () => page.evaluate(() => [...document.querySelectorAll("[data-kind='text']")].map((el) => { const range = document.createRange(); range.selectNodeContents(el); return range.getClientRects().length; }));
    await show(slide, drawing);
    const wide = await rows();
    for (const width of [1920, 390, 320]) {
      await page.evaluate((w) => { document.getElementById("root")!.style.width = `${w}px`; }, width);
      const box = (await page.locator("[data-canvas]").boundingBox())!;
      expect(Math.round(box.width)).toBe(width);
      expect(Math.round(box.height)).toBe(Math.round((width * 9) / 16));
      expect(await rows()).toEqual(wide);
    }
    await page.evaluate(() => { document.getElementById("root")!.style.width = "1280px"; });
  });

  // ZIFFR_STRESS_SHEET=<file.png> puts the hardest cases side by side, labelled, fifteen to a file.
  it.runIf(SHEET)("makes a contact sheet of the hardest numbers", async () => {
    const all = new Map(stressSamples().map((s) => [s.name, s]));
    const designs = Object.keys(DECK_DESIGNS) as DeckDesignId[];
    const shots: string[] = [];
    await page.setViewportSize({ width: 1280, height: 720 });
    for (const [i, name] of (process.env.ZIFFR_STRESS_CASES?.split(";") ?? HARDEST).entries()) {
      const stress = all.get(name)!;
      const design = designs[i % designs.length]!;
      const input = realistic(design, "ziffr-light", { slides: [slideOf(stress.slide.type, stress.slide)], data: { ...DECK.data, ...stress.data } });
      const drawing = drawDeck(input, TYPES);
      await show(drawing.slides[0]!, drawing);
      const picture = (await page.locator("[data-canvas]").screenshot()).toString("base64");
      shots.push(`<figure><figcaption>${i + 1}. ${name} (${design})</figcaption><img src="data:image/png;base64,${picture}"></figure>`);
    }
    const sheet = await browser.newPage({ viewport: { width: 1980, height: 600 } });
    for (let n = 0; n * 15 < shots.length; n++) {
      await sheet.setContent(`<style>body{margin:0;padding:10px;background:#999;display:grid;grid-template-columns:repeat(3,640px);gap:10px 10px;font:16px sans-serif}figure{margin:0}img{width:640px;display:block}</style>${shots.slice(n * 15, n * 15 + 15).join("")}`);
      await sheet.screenshot({ path: n ? SHEET!.replace(/[.]png$/, `-${n + 1}.png`) : SHEET!, fullPage: true });
    }
    await sheet.close();
  });

  it.runIf(PICTURES)("saves pictures", async () => {
    mkdirSync(PICTURES!, { recursive: true });
    await page.setViewportSize({ width: 1280, height: 720 });
    for (const design of DESIGNS) {
      for (const theme of ["ziffr-light", "paris", "tokyo", "oslo", "franklin", "print", "faint", "survey", "frontpage", "newsprint"]) {
        const input = realistic(design, theme);
        const drawing = drawDeck(input, TYPES);
        for (const [i, slide] of drawing.slides.entries()) {
          await show(slide, drawing);
          await page.locator("[data-canvas]").screenshot({ path: path.join(PICTURES!, `${design}_${theme}_${String(i + 1).padStart(2, "0")}_${slide.type}.png`) });
        }
      }
      for (const theme of ["ziffr-light", "tokyo"]) {
        for (const [n, deck] of sampleDecks().entries()) {
          const input = realistic(design, theme, deck);
          const drawing = drawDeck(input, TYPES);
          for (const [i, slide] of drawing.slides.entries()) {
            await show(slide, drawing);
            await page.locator("[data-canvas]").screenshot({ path: path.join(PICTURES!, `${design}_sample_${theme}_${String(n).padStart(2, "0")}_${i + 1}_${slide.type}.png`) });
          }
        }
      }
      const hard = hardDeck(packNames());
      const input = realistic(design, "ziffr-light", { ...hard });
      const drawing = drawDeck(input, TYPES);
      for (const [i, slide] of drawing.slides.entries()) {
        await show(slide, drawing);
        await page.locator("[data-canvas]").screenshot({ path: path.join(PICTURES!, `${design}_hard_${String(i + 1).padStart(2, "0")}_${slide.type}.png`) });
      }
    }
  });
});
