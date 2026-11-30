// The font files Ziffr serves itself (GLOSSARY: Theme): each font ships whole, with its licence, from this Installation
// only, and nothing but a Theme that names it asks for it.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { FONTS } from "@ziffr/core/themes";
import { describe, expect, it } from "vitest";

const PUBLIC = fileURLToPath(new URL("../../public", import.meta.url));
const SRC = fileURLToPath(new URL("..", import.meta.url));
const own = Object.entries(FONTS).filter(([, f]) => f.href?.startsWith("/"));
const family = (stack: string) => stack.split(",")[0].replaceAll('"', "");

describe("the fonts Ziffr serves itself", () => {
  it("are the folders under public/fonts, no more and no fewer", () => {
    expect(readdirSync(join(PUBLIC, "fonts")).sort()).toEqual(own.map(([id]) => id).sort());
  });

  it.each(own)("%s ships its licence, its stylesheet and every file the stylesheet names", (id, font) => {
    const dir = join(PUBLIC, "fonts", id);
    expect(font.href).toBe(`/fonts/${id}/font.css`);
    expect(readFileSync(join(dir, "OFL.txt"), "utf8")).toContain("SIL OPEN FONT LICENSE Version 1.1");

    const css = readFileSync(join(PUBLIC, font.href!), "utf8");
    // Nothing from another site, and no other stylesheet.
    expect(css).not.toMatch(/https?:|@import|url\(\s*["']?\//);
    const faces = css.match(/@font-face\s*\{[^}]*\}/g) ?? [];
    expect(faces.length).toBeGreaterThan(0);
    const files = faces.map((face) => {
      expect(face).toContain(`font-family: "${family(font.stack)}";`);
      expect(face).toContain("unicode-range: ");
      const url = /src: url\("([a-z-]+\.woff2)"\) format\("woff2"\);/.exec(face);
      expect(url, face).not.toBeNull();
      return url![1];
    });
    for (const file of files) {
      const path = join(dir, file);
      expect(existsSync(path), file).toBe(true);
      expect(readFileSync(path).subarray(0, 4).toString("latin1"), file).toBe("wOF2");
      expect(statSync(path).size, file).toBeLessThan(200_000);
    }
    expect(readdirSync(dir).sort()).toEqual([...files, "OFL.txt", "font.css"].sort());
  });

  it("are named by no page and no stylesheet of the app, so only a Theme loads one", () => {
    const names = new RegExp(`/fonts/|${own.map(([, f]) => family(f.stack)).join("|")}`);
    const sources = readdirSync(SRC, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.(tsx?|css)$/.test(f) && !/\.test\.tsx?$/.test(f))
      .map((f) => join(SRC, f));
    expect(sources.length).toBeGreaterThan(100);
    // The middleware names the folder to let it through; it loads nothing.
    const naming = sources.filter((f) => names.test(readFileSync(f, "utf8"))).map((f) => relative(SRC, f));
    expect(naming.filter((f) => f !== "middleware.ts")).toEqual([]);
  });
});
