#!/usr/bin/env node
// Renders the installable web app's icons (#143) from the one source, apps/web/public/icons/icon.svg: the sizes the
// manifest names, the square ("maskable") ones Android crops into its own shape, the apple-touch-icon iOS puts on the
// home screen, the favicon, and the brand files to download (public/brand). The wordmark (the mark beside the name, #1648) has a
// source of its own, docs/brand/ziffr-wordmark.svg; its dark variant, its PNGs, the pictures emails attach and the
// outline of the word for the app come from it. The output is checked in, so run this only after changing a source.
//
//   node scripts/app-icons.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const WEB = join(import.meta.dirname, "../apps/web");
// sharp comes with Next (apps/web's dependency), so the repository needs no image tool of its own.
const sharp = createRequire(createRequire(join(WEB, "package.json")).resolve("next"))("sharp");

const rounded = readFileSync(join(WEB, "public/icons/icon.svg"));
// Android and iOS cut their own shape out of a full square, so those icons get no corners of their own. The mark sits
// inside the middle 80% that every crop keeps.
const square = Buffer.from(rounded.toString().replace('rx="112"', 'rx="0"'));

const png = (svg, size) => sharp(svg, { density: Math.ceil((72 * size) / 512) + 1 }).resize(size, size).png().toBuffer();

const out = [
  ["public/icons/icon-192.png", rounded, 192],
  ["public/icons/icon-512.png", rounded, 512],
  ["public/icons/maskable-192.png", square, 192],
  ["public/icons/maskable-512.png", square, 512],
  ["public/icons/apple-touch-icon.png", square, 180],
];
for (const [file, svg, size] of out) writeFileSync(join(WEB, file), await png(svg, size));

// A .ico may hold PNG images as they are: a 6-byte header, a 16-byte entry per image, then the images.
const images = await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(rounded, size) })));
const header = Buffer.alloc(6 + 16 * images.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(images.length, 4);
let offset = header.length;
images.forEach(({ size, data }, i) => {
  const at = 6 + 16 * i;
  header.writeUInt8(size, at);
  header.writeUInt8(size, at + 1);
  header.writeUInt16LE(1, at + 4);
  header.writeUInt16LE(32, at + 6);
  header.writeUInt32LE(data.length, at + 8);
  header.writeUInt32LE(offset, at + 12);
  offset += data.length;
});
writeFileSync(join(WEB, "src/app/favicon.ico"), Buffer.concat([header, ...images.map((i) => i.data)]));

// The brand files operators download (#650), served by the app at /brand/: the logo as it is and as a PNG, and the two
// chat pictures. Telegram and Slack cut their own shape (a circle, rounded corners) out of a full square, so both get the
// square version; the mark's corners lie within 60% of the way from the middle to the edge, inside any such cut.
const BRAND = join(WEB, "public/brand");
mkdirSync(BRAND, { recursive: true });
writeFileSync(join(BRAND, "ziffr-logo.svg"), rounded);
writeFileSync(join(BRAND, "ziffr-logo.png"), await png(rounded, 1024));
writeFileSync(join(BRAND, "ziffr-telegram-bot.png"), await png(square, 640));
writeFileSync(join(BRAND, "ziffr-slack-app.png"), await png(square, 1024));
// The two pictures of the Teams app file (spec 0076): the full square, and Teams' outline picture, which is white on
// transparent: the mark without its background, cut to the mark with a little room around it.
const outline = Buffer.from(rounded.toString()
  .replace(/<rect width="512" height="512"[^>]*\/>/, "")
  .replace(/fill="#[0-9a-f]{6}"/g, 'fill="#ffffff"')
  .replace('viewBox="0 0 512 512"', 'viewBox="132 132 248 248" width="512" height="512"'));
writeFileSync(join(BRAND, "ziffr-teams-color.png"), await png(square, 192));
writeFileSync(join(BRAND, "ziffr-teams-outline.png"), await png(outline, 32));

// The wordmark (#1648). The source is the one for light grounds. On dark grounds the word is light and the mark gets a
// hairline edge, so that its dark board stays visible; nothing else differs.
const DOCS = join(import.meta.dirname, "../docs/brand");
const wordmark = readFileSync(join(DOCS, "ziffr-wordmark.svg"), "utf8");
const shapes = rounded.toString().split("\n").map((line) => line.trim()).filter((line) => /^<(rect|polygon) /.test(line));
if (!shapes.every((shape) => wordmark.includes(shape))) throw new Error("The wordmark's mark differs from icons/icon.svg.");
const word = wordmark.match(/<path fill="#1c1b18" d="([^"]+)"\/>/)?.[1];
if (!word) throw new Error("The wordmark has no word in the ink colour.");
const edge = '<rect x="6" y="6" width="500" height="500" rx="106" fill="none" stroke="#f8f4f1" stroke-opacity="0.3" stroke-width="12"/>';
const wordmarkDark = wordmark
  .replace(/<!--[\s\S]*?-->/, "<!-- The Ziffr wordmark for dark grounds, generated from ziffr-wordmark.svg by scripts/app-icons.mjs: never edit it. -->")
  .replace('<path fill="#1c1b18"', `${edge}\n  <path fill="#f4f3ef"`);
writeFileSync(join(DOCS, "ziffr-wordmark-dark.svg"), wordmarkDark);
// The PNGs have a transparent ground and are 256 px high: sharp at several times the size an email shows them.
for (const [name, svg] of [["ziffr-wordmark", wordmark], ["ziffr-wordmark-dark", wordmarkDark]]) {
  writeFileSync(join(BRAND, `${name}.svg`), svg);
  writeFileSync(join(BRAND, `${name}.png`), await sharp(Buffer.from(svg), { density: 144 }).resize(595, 256).png().toBuffer());
}
// The wordmark as an email attaches it (#1649): three times the size shown, with the clear space of a quarter of the
// mark's height inside the picture. The light one stands on the card colour of the email values, so that it also reads
// where a mail app darkens an email by itself and keeps its pictures; the dark one has a transparent ground.
const ROOT = join(import.meta.dirname, "..");
const card = readFileSync(join(ROOT, "packages/design-tokens/generated/email.ts"), "utf8").match(/light: \{[^}]*?\bcard: "(#[0-9a-f]{6})"/)?.[1];
if (!card) throw new Error("The email values have no light card colour.");
const emailPng = async (svg, ground) => {
  const rect = ground ? `<rect x="-128" y="-128" width="1446" height="768" rx="128" fill="${ground}"/>` : "";
  const framed = svg.replace(/viewBox="0 0 1190 512" width="1190" height="512"([^>]*)>/, (_, rest) => `viewBox="-128 -128 1446 768" width="1446" height="768"${rest}>${rect}`);
  if (framed === svg) throw new Error("The wordmark is no longer 1190 by 512.");
  return (await sharp(Buffer.from(framed), { density: 72 }).resize(270, 144, { fit: "fill" }).png({ compressionLevel: 9 }).toBuffer()).toString("base64");
};
writeFileSync(join(ROOT, "packages/core/src/email-wordmark.generated.ts"), [
  "// Generated by scripts/app-icons.mjs from docs/brand/ziffr-wordmark.svg. Never edit.",
  "// The Ziffr wordmark as the email layout attaches it (spec 0079), kept here so that sending needs no file or address.",
  "",
  "/** The wordmark as PNG in base64: for light grounds on the email card colour, for dark grounds on none. */",
  "export const EMAIL_WORDMARK_PNG = {",
  `  light: "${await emailPng(wordmark, card)}",`,
  `  dark: "${await emailPng(wordmarkDark, null)}",`,
  "};",
  "",
].join("\n"));
writeFileSync(join(WEB, "src/components/wordmark.generated.ts"), [
  "// Generated by scripts/app-icons.mjs from docs/brand/ziffr-wordmark.svg. Never edit.",
  "",
  '/** The word "Ziffr" as an outline, on the 512 grid of the mark. */',
  `export const WORD_PATH = "${word}";`,
  "",
].join("\n"));
console.log("Wrote the app icons, the favicon and the brand files.");
