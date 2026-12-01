// The generator of the design tokens: turns tokens.json (the one source) into the files that go to the app and the website
// (tokens.css), to emails, to the two Standard Themes (GLOSSARY: Standard Theme) and to the brand guide. Pure: it takes the
// parsed JSON and returns each file's text by its path, so the script and the tests build the very same thing.
import { contrast, difference, seenLab, VISIONS } from "./colour.mjs";
import { COLOUR_APART, DATA, LEAST, LIGHTNESS_APART, MARKS_ON, pairs, TEXT_ON } from "./pairs.mjs";

/**
 * A colour as W3C Design Tokens writes it: oklch parts for browsers that read them, and the sRGB fallback.
 * @typedef {{ colorSpace: "oklch", components: [number, number, number], alpha?: number, hex: string }} Colour
 */
/** @typedef {{ value: number, unit: string }} Size */
/** @typedef {{ color: Colour, offsetX: Size, offsetY: Size, blur: Size, spread: Size }} ShadowLayer */
/** @typedef {Record<string, any>} Tree */
/** @typedef {"light" | "dark"} Mode */

/** The two colour sets every semantic and component colour comes in. */
export const MODES = /** @type {const} */ (["light", "dark"]);

const NOTE = "Generated from packages/design-tokens/tokens.json by `pnpm --filter @ziffr/design-tokens generate`. Do not edit.";
/** The same note for an SVG file, whose XML comments may not hold two hyphens in a row. */
const SVG_NOTE = "Generated from packages/design-tokens/tokens.json by the generate script of @ziffr/design-tokens. Do not edit.";

/** The value of the token at a dotted path, with aliases like {primitive.color.blue.600} followed. @param {Tree} tokens @param {string} path @returns {any} */
function resolve(tokens, path, seen = new Set()) {
  if (seen.has(path)) throw new Error(`Token ${path} points at itself`);
  const node = path.split(".").reduce((at, key) => (at && Object.hasOwn(at, key) ? at[key] : undefined), /** @type {any} */ (tokens));
  if (node?.$value === undefined) throw new Error(`No token ${path}`);
  const alias = typeof node.$value === "string" ? /^\{(.+)\}$/.exec(node.$value) : null;
  return alias ? resolve(tokens, alias[1], seen.add(path)) : node.$value;
}

/** Every token of a group by name, resolved, in the order written. @param {Tree} tokens @param {string} path @returns {[string, any][]} */
export function group(tokens, path) {
  const node = path.split(".").reduce((at, key) => at?.[key], /** @type {any} */ (tokens));
  if (!node) throw new Error(`No token group ${path}`);
  return Object.keys(node).filter((name) => !name.startsWith("$")).map((name) => [name, resolve(tokens, `${path}.${name}`)]);
}

/** The semantic and component colours of one mode, by the name components use. @param {Tree} tokens @param {Mode} mode @returns {Record<string, Colour>} */
export const colours = (tokens, mode) => Object.fromEntries([...group(tokens, `semantic.color.${mode}`), ...group(tokens, `component.color.${mode}`)]);

/** A colour in CSS as oklch(). @param {Colour} c */
function oklchText({ components: [l, c, h], alpha }) {
  return `oklch(${Number((l * 100).toFixed(2))}% ${c} ${h}${alpha === undefined ? "" : ` / ${alpha}`})`;
}

/** A colour in CSS for browsers without oklch(): its sRGB hex, with the alpha as two more digits. @param {Colour} c */
function hexText({ hex, alpha }) {
  return alpha === undefined ? hex : `${hex}${Math.round(alpha * 255).toString(16).padStart(2, "0")}`;
}

const size = (/** @type {Size} */ s) => (s.value === 0 ? "0" : `${s.value}${s.unit}`);
const family = (/** @type {string[]} */ names, quote = '"') => names.map((n) => (n.includes(" ") || /^[A-Z]/.test(n) ? `${quote}${n}${quote}` : n)).join(", ");
const shadow = (/** @type {ShadowLayer[]} */ layers, /** @type {(c: Colour) => string} */ paint) => layers.map((s) => `${size(s.offsetX)} ${size(s.offsetY)} ${size(s.blur)} ${size(s.spread)} ${paint(s.color)}`).join(", ");

/** The custom properties of one mode, one line each. @param {Tree} tokens @param {Mode} mode @param {(c: Colour) => string} paint */
const modeLines = (tokens, mode, paint) => [
  `color-scheme: ${mode};`,
  ...Object.entries(colours(tokens, mode)).map(([name, c]) => `--${name}: ${paint(c)};`),
  ...group(tokens, `semantic.shadow.${mode}`).map(([name, layers]) => `--shadow-${name}: ${shadow(layers, paint)};`),
];

/** The properties that are the same in light and dark. @param {Tree} tokens */
const sharedLines = (tokens) => [
  ...group(tokens, "semantic.font").filter(([name]) => name !== "mail").map(([name, v]) => `--font-${name}: ${family(v)};`),
  ...group(tokens, "semantic.text").map(([name, v]) => `--text-${name}: ${size(v)};`),
  ...group(tokens, "semantic.space").map(([name, v]) => `--space-${name}: ${size(v)};`),
  `--radius: ${size(resolve(tokens, "semantic.radius.base"))};`,
  ...group(tokens, "component.radius").map(([name, v]) => `--radius-${name}: ${size(v)};`),
  ...group(tokens, "semantic.duration").map(([name, v]) => `--dur-${name}: ${size(v)};`),
  ...group(tokens, "semantic.ease").map(([name, v]) => `--ease-${name}: cubic-bezier(${v.join(", ")});`),
];

const rule = (/** @type {string} */ selector, /** @type {string[]} */ lines, pad = "") => `${pad}${selector} {\n${lines.map((l) => `${pad}  ${l}\n`).join("")}${pad}}\n`;

/** Light, dark and "follow the device", as the root's `data-appearance` asks (GLOSSARY: Appearance). @param {Tree} tokens @param {(c: Colour) => string} paint */
const appearances = (tokens, paint, pad = "") => [
  rule(":root", modeLines(tokens, "light", paint), pad),
  rule(':root[data-appearance="dark"]', modeLines(tokens, "dark", paint), pad),
  `${pad}@media (prefers-color-scheme: dark) {\n${rule(':root[data-appearance="system"]', modeLines(tokens, "dark", paint), `${pad}  `)}${pad}}\n`,
].join("");

/** tokens.css: the shared scales, the colours as sRGB, and the same colours again as oklch() where the browser reads it. @param {Tree} tokens */
function css(tokens) {
  return [
    `/* ${NOTE} */\n`,
    rule(":root", sharedLines(tokens)),
    "\n/* Colours: sRGB, for every browser. */\n",
    appearances(tokens, hexText),
    "\n/* The same colours as oklch(). A custom property takes any text, so only a query can choose between the two. */\n",
    `@supports (color: oklch(0% 0 0)) {\n${appearances(tokens, oklchText, "  ")}}\n`,
  ].join("");
}

const camel = (/** @type {string} */ name) => name.replace(/-(\w)/g, (_, c) => c.toUpperCase());
const upper = (/** @type {Colour} */ c) => c.hex.toUpperCase();

/** email.ts: mail clients ignore oklch(), custom properties and web fonts, so emails get plain hex and a web-safe stack. @param {Tree} tokens */
function email(tokens) {
  const set = (/** @type {Mode} */ mode) => Object.entries(colours(tokens, mode)).map(([name, c]) => `    ${camel(name)}: "${c.hex}",\n`).join("");
  const radius = (/** @type {string} */ name) => resolve(tokens, `component.radius.${name}`).value;
  return [
    `// ${NOTE}\n// The look of Ziffr's emails: sRGB colours, a web-safe font stack and the corner radii in pixels.\n\n`,
    `/** The fonts of an email; quoted names use single quotes so the stack fits in a style attribute. */\n`,
    `export const EMAIL_FONT_STACK = ${JSON.stringify(family(resolve(tokens, "semantic.font.mail"), "'"))};\n\n`,
    "/** Ziffr's colours by the name components use, light and dark. */\n",
    `export const EMAIL_COLOURS = {\n${MODES.map((mode) => `  ${mode}: {\n${set(mode)}  },\n`).join("")}} as const;\n\n`,
    "/** Corner radii in pixels. */\n",
    `export const EMAIL_RADIUS = { card: ${radius("card")}, control: ${radius("control")} } as const;\n`,
  ].join("");
}

/** One mode's colours under the names a Theme file uses (@ziffr/pack, theme-file). @param {Tree} tokens @param {Mode} mode */
function themeColours(tokens, mode) {
  const c = colours(tokens, mode);
  const of = (/** @type {string} */ name) => upper(c[name]);
  return {
    canvas: of("background"), surface: of("card"), ink: of("foreground"), muted: of("muted-foreground"), rule: of("border"),
    accent: of("chart-1"), data: [1, 2, 3, 4, 5].map((n) => of(`chart-${n}`)), good: of("good"), bad: of("destructive"),
    band: of("target-band"), cover: of("sidebar"), coverText: of("sidebar-foreground"), coverAccent: of("sidebar-primary"),
    soft: of("slide-soft"),
  };
}

/**
 * A Standard Theme as a Theme file. Ziffr Light carries the dark colours as its dark variant (format /3); Ziffr Dark is the
 * dark colours themselves (format /2, as it has cover colours).
 * @param {Tree} tokens @param {Mode} mode
 */
function themeFile(tokens, mode) {
  const font = resolve(tokens, "semantic.font.sans")[0].toLowerCase();
  const file = {
    format: mode === "light" ? "ziffr.theme/3" : "ziffr.theme/2",
    name: mode === "light" ? "Ziffr Light" : "Ziffr Dark",
    colors: themeColours(tokens, mode),
    fonts: { heading: font, body: font, figures: font },
    radius: resolve(tokens, "component.radius.card").value,
    cards: "flat",
    ...(mode === "light" ? { dark: themeColours(tokens, "dark") } : {}),
    slides: { logoPosition: "top-right", logoWidth: 140, showSlideNumber: true, titleSize: 56, bodySize: 24 },
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

/** The rows of the brand guide: each semantic and component colour, light and dark. @param {Tree} tokens */
const swatchRows = (tokens) => Object.keys(colours(tokens, "light")).map((name) => ({ name, light: colours(tokens, "light")[name], dark: colours(tokens, "dark")[name] }));

/** brand/swatches.md: the table of colours for the brand guide. @param {Tree} tokens */
function swatchTable(tokens) {
  const cells = (/** @type {Colour} */ c) => `\`${c.hex}\` | \`${oklchText(c)}\``;
  return [
    `<!-- ${NOTE} -->\n\n# Colour values\n\n![Ziffr's colours, light and dark](swatches.svg)\n\n`,
    "| Name | Light | Light, oklch | Dark | Dark, oklch |\n| --- | --- | --- | --- | --- |\n",
    ...swatchRows(tokens).map((r) => `| \`--${r.name}\` | ${cells(r.light)} | ${cells(r.dark)} |\n`),
  ].join("");
}

/**
 * A picture of colours, one row per name, light and dark: brand/swatches.svg holds them all, brand/chart-palette.svg
 * those of charts. @param {Tree} tokens @param {string} title @param {(name: string) => boolean} [wanted]
 */
function swatchPicture(tokens, title, wanted = () => true) {
  const rows = swatchRows(tokens).filter((r) => wanted(r.name));
  const height = 56 + rows.length * 32;
  const label = (/** @type {number} */ x, /** @type {number} */ y, /** @type {string} */ words) => `  <text x="${x}" y="${y}">${words}</text>\n`;
  const box = (/** @type {number} */ x, /** @type {number} */ y, /** @type {Colour} */ c) => `  <rect x="${x}" y="${y}" width="56" height="24" rx="6" fill="${c.hex}" stroke="#8a8679" stroke-width="0.5"/>\n`;
  return [
    `<!-- ${SVG_NOTE} -->\n<svg xmlns="http://www.w3.org/2000/svg" width="520" height="${height}" viewBox="0 0 520 ${height}" font-family="sans-serif" font-size="13" fill="#1c1b18" role="img" aria-label="${title}">\n`,
    `  <rect width="520" height="${height}" fill="#ffffff"/>\n`,
    label(16, 28, "Name"), label(220, 28, "Light"), label(370, 28, "Dark"),
    ...rows.flatMap((r, i) => {
      const y = 44 + i * 32;
      return [label(16, y + 17, `--${r.name}`), box(220, y, r.light), label(284, y + 17, r.light.hex), box(370, y, r.dark), label(434, y + 17, r.dark.hex)];
    }),
    "</svg>\n",
  ].join("");
}

/** A figure cut (never rounded up) to so many places, so a pair just under its bar never reads as reaching it. */
const cut = (/** @type {number} */ v, /** @type {number} */ places) => (Math.floor(v * 10 ** places) / 10 ** places).toFixed(places);

/** brand/contrast.md: the brand guide's contrast checks, computed over the pairs the tests hold. @param {Tree} tokens */
function contrastPage(tokens) {
  const [light, dark] = MODES.map((mode) => colours(tokens, mode));
  const table = (/** @type {string} */ first, /** @type {[string, string][]} */ list) => [
    `| ${first} | On | Light | Dark |\n| --- | --- | ---: | ---: |\n`,
    ...list.map(([c, ground]) => `| \`--${c}\` | \`--${ground}\` | ${[light, dark].map((all) => `${cut(contrast(all[c].hex, all[ground].hex), 2)}`).join(" | ")} |\n`),
  ].join("");
  const lightness = (/** @type {Record<string, Colour>} */ all, /** @type {typeof VISIONS[number]} */ vision) => Math.abs(seenLab(all.good.hex, vision)[0] - seenLab(all.bad.hex, vision)[0]);
  const seen = { normal: "normal sight", deuteranopia: "no working green cones (deuteranopia)", protanopia: "no working red cones (protanopia)" };
  return [
    `<!-- ${NOTE} -->\n\n# Contrast checks\n\n`,
    "These figures are computed from the colour values, and the package's tests fail when one is under its least. Ratios are WCAG 2 contrast ratios of the sRGB values, cut to two places: 7.25 means 7.25 to 1.\n",
    `\n## Text: at least ${LEAST.text} to 1\n\n`,
    table("Text", pairs(TEXT_ON)),
    `\n## Field edges and focus marks: at least ${LEAST.graphic} to 1\n\n`,
    table("Mark", pairs(MARKS_ON)),
    `\n## Data colours: at least ${LEAST.graphic} to 1 on a card\n\n`,
    table("Data colour", DATA.map((c) => /** @type {[string, string]} */ ([c, "card"]))),
    "\n## Good and Bad\n\n",
    `Their difference in CIELAB lightness is at least ${LIGHTNESS_APART.light} in light and ${LIGHTNESS_APART.dark} in dark.\n\n`,
    "| Lightness apart, seen with | Light | Dark |\n| --- | ---: | ---: |\n",
    ...VISIONS.map((v) => `| ${seen[v]} | ${cut(lightness(light, v), 1)} | ${cut(lightness(dark, v), 1)} |\n`),
    "\nWithout working green or red cones they must also differ in colour (CIE76).\n\n",
    "| Colour difference, seen with | At least | Light | Dark |\n| --- | ---: | ---: | ---: |\n",
    .../** @type {const} */ (["deuteranopia", "protanopia"]).map((v) => `| ${seen[v]} | ${COLOUR_APART[v]} | ${[light, dark].map((all) => cut(difference(all.good.hex, all.bad.hex, v), 1)).join(" | ")} |\n`),
  ].join("");
}

/** Every generated file by its path under generated/. @param {Tree} tokens @returns {Record<string, string>} */
export function build(tokens) {
  return {
    "tokens.css": css(tokens),
    "email.ts": email(tokens),
    "themes/ziffr-light.ziffr-theme.json": themeFile(tokens, "light"),
    "themes/ziffr-dark.ziffr-theme.json": themeFile(tokens, "dark"),
    "brand/swatches.md": swatchTable(tokens),
    "brand/swatches.svg": swatchPicture(tokens, "Ziffr's colours, light and dark"),
    "brand/chart-palette.svg": swatchPicture(tokens, "Ziffr's chart colours, light and dark", (name) => DATA.includes(name) || name === "target-band"),
    "brand/contrast.md": contrastPage(tokens),
  };
}
