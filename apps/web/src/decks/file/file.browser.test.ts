// The screen against the file (spec 0069; GLOSSARY: Slide, Deck Design): every object of every slide of the sample
// deck, in both kinds of .pptx and both Deck Designs, stands in the file within 2 px of where the screen renderer draws
// it in a headless Chromium. A placeholder with no place of its own takes the layout's or master's, as PowerPoint does.
import { readFileSync } from "node:fs";

import { chromium, type Browser, type Page } from "@playwright/test";
import type { DeckDesignId } from "@ziffr/core/deck-drawing/designs";
import type { DeckFont } from "@ziffr/core/deck-drawing/fonts";
import { flatten } from "@ziffr/core/deck-drawing/objects";
import { strFromU8, unzipSync } from "fflate";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { deckFontFiles } from "../../../../../scripts/deck-fonts.mjs";
import { slideFontStack } from "../slides/fonts";
import { SlideView } from "../slides/slide-view";
import { sampleDrawing } from "./check/sample-deck";
import { writeDeckFile, type DeckFileKind } from "./write-deck-file";

/** The placeholder types of the file and what the drawing calls them. */
const PLACEHOLDERS: Record<string, string> = { title: "title", ftr: "source", sldNum: "number" };

type Rect = { x: number; y: number; w: number; h: number; kind: string };

let browser: Browser;
let page: Page;

beforeAll(async () => {
  const files = await deckFontFiles();
  // The family the renderer asks for first.
  const family = (font: DeckFont) => slideFontStack(font).split(",")[0]!.replaceAll('"', "");
  const faces = files.map((f) => `@font-face{font-family:"${family(f.id as DeckFont)}";font-weight:${f.weight};src:url(data:font/ttf;base64,${readFileSync(f.path).toString("base64")}) format("truetype")}`);
  browser = await chromium.launch({ args: ["--font-render-hinting=none"] });
  page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.setContent(`<!doctype html><meta charset="utf-8"><style>${faces.join("")}body{margin:0}</style><div id="root" style="width:1280px"></div>`);
  await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())).then(() => undefined));
});

afterAll(() => browser?.close());

/** Where everything of one slide stands on screen, by object id. */
async function onScreen(html: string): Promise<Record<string, Rect>> {
  return page.evaluate(async (markup) => {
    document.getElementById("root")!.innerHTML = markup;
    await document.fonts.ready;
    const canvas = document.querySelector("[data-canvas]")!.getBoundingClientRect();
    return Object.fromEntries(
      [...document.querySelectorAll("[data-id]")].map((e) => {
        const r = e.getBoundingClientRect();
        return [e.getAttribute("data-id")!, { x: r.x - canvas.x, y: r.y - canvas.y, w: r.width, h: r.height, kind: e.getAttribute("data-kind") ?? "" }];
      }),
    );
  }, html);
}

const px = (emu: string) => Number(emu) / 9525;
const PLACE = /<a:off x="(-?\d+)" y="(-?\d+)"\s*\/>\s*<a:ext cx="(\d+)" cy="(\d+)"/;

const placeOf = (xml: string) => {
  const m = PLACE.exec(xml);
  return m ? { x: px(m[1]!), y: px(m[2]!), w: px(m[3]!), h: px(m[4]!) } : undefined;
};

const placeholderPlace = (xml: string, type: string) => {
  const shape = (xml.match(/<p:sp>[\s\S]*?<\/p:sp>/g) ?? []).find((s) => s.includes(`<p:ph type="${type}"`));
  return shape ? placeOf(shape) : undefined;
};

describe("a deck's file against its screen", () => {
  const cases = (["powerpoint", "google"] as DeckFileKind[]).flatMap((kind) => (["band", "column", "column-right", "takeaway-bar", "editorial", "open", "big-number", "compact"] as DeckDesignId[]).map((design) => ({ kind, design })));

  it.each(cases)("stands within 2 px, $kind file, $design design", async ({ kind, design }) => {
    const drawing = sampleDrawing(design, kind);
    const files = unzipSync(await writeDeckFile(drawing, { kind, title: "Sample" }));
    const part = (name: string) => strFromU8(files[name]!);
    const master = part("ppt/slideMasters/slideMaster1.xml");
    const wrong: string[] = [];
    let compared = 0;

    for (const [i, slide] of drawing.slides.entries()) {
      const screen = await onScreen(renderToStaticMarkup(createElement(SlideView, { slide, look: drawing.look })));
      const xml = part(`ppt/slides/slide${i + 1}.xml`);
      const layout = part(`ppt/slideLayouts/${/slideLayout\d+\.xml/.exec(part(`ppt/slides/_rels/slide${i + 1}.xml.rels`))![0]}`);
      const objects = flatten(slide.objects);

      for (const element of xml.matchAll(/<p:(sp|cxnSp|graphicFrame|pic)>[\s\S]*?<\/p:\1>/g)) {
        const [body, tag] = [element[0], element[1]!];
        const ph = /<p:ph type="(\w+)"/.exec(body)?.[1];
        const id = ph ? objects.find((o) => "placeholder" in o && o.placeholder === PLACEHOLDERS[ph])?.id : /<p:cNvPr id="\d+" name="([^"]*)"/.exec(body)?.[1];
        let seen = id ? screen[id] : undefined;
        let file = placeOf(body) ?? (ph ? (placeholderPlace(layout, ph) ?? placeholderPlace(master, ph)) : undefined);
        if (!seen || !file) {
          wrong.push(`${slide.type} ${id ?? ph}: not found ${seen ? "in the file" : "on screen"}`);
          continue;
        }
        if (seen.kind === "line") {
          // A line's picture on screen has 8 px of room around it.
          seen = { ...seen, x: seen.x + 8, y: seen.y + 8, w: seen.w - 16, h: seen.h - 16 };
        } else if (tag === "sp" && !ph) {
          // A screen border lies inside its box; the file's outline is centred on an edge drawn half its width inside.
          const width = /<p:spPr>[\s\S]*?<a:ln w="(\d+)"/.exec(body)?.[1];
          if (width) {
            const w = px(width);
            file = { x: file.x - w / 2, y: file.y - w / 2, w: file.w + w, h: file.h + w };
          }
        }
        compared++;
        // A text box is as tall as its words on screen, which a file does not say: its place and width count.
        const sides = seen.kind === "text" ? (["x", "y", "w"] as const) : (["x", "y", "w", "h"] as const);
        if (sides.some((side) => Math.abs(file[side] - seen[side]) > 2)) {
          wrong.push(`${slide.type} ${id}: file ${sides.map((s) => Math.round(file[s]))} screen ${sides.map((s) => Math.round(seen[s]))}`);
        }
      }
    }
    expect(wrong.slice(0, 30)).toEqual([]);
    // Nothing is proved by a file with next to nothing in it.
    expect(compared).toBeGreaterThan(drawing.slides.length * 3);
  });
});
