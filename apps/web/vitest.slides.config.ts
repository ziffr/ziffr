// The browser check of the deck slides (spec 0069): every slide type drawn in a headless Chromium and measured. It
// needs the browser (`playwright install chromium-headless-shell`) and, once, the fonts from their host, so it has its own
// config and `pnpm --filter @ziffr/web test:slides`. In parts (ZIFFR_SLIDES_PART, part.ts), the first part also runs every
// other browser test; the later parts run only their share of the slide check.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { slidesPart } from "./src/test/slides-part";

const first = slidesPart(process.env.ZIFFR_SLIDES_PART).part === 1;

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  esbuild: { jsx: "automatic" },
  test: { include: [first ? "src/**/*.browser.test.ts" : "src/decks/slides/check/slides.browser.test.ts"], testTimeout: 300_000, hookTimeout: 120_000 },
});
