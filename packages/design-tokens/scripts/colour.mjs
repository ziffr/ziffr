// Colour sums for the design tokens: sRGB and oklch both ways, WCAG 2 contrast, CIELAB lightness and difference, and how a
// colour looks without working red or green cones. Used by the generator and by the tests. No dependencies. Pure.

/** The kinds of vision a colour is looked at in: normal, and without working green (deutan) or red (protan) cones. */
export const VISIONS = /** @type {const} */ (["normal", "deuteranopia", "protanopia"]);

/** @typedef {typeof VISIONS[number]} Vision */
/** @typedef {[number, number, number]} Triple */

// Machado et al. (2009), severity 1, on linear sRGB.
const SIMULATIONS = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
};

/** A #RRGGBB colour as three numbers from 0 to 255. @param {string} hex @returns {Triple} */
function rgb(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error(`Not a #rrggbb colour: ${hex}`);
  return [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
}

const decode = (/** @type {number} */ v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const encode = (/** @type {number} */ v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const times = (/** @type {number[][]} */ m, /** @type {number[]} */ v) => /** @type {Triple} */ (m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]));

/** A #RRGGBB colour in linear light, each part from 0 to 1. @param {string} hex */
const linear = (hex) => /** @type {Triple} */ (rgb(hex).map((c) => decode(c / 255)));

/** The WCAG 2 relative luminance of a colour. @param {string} hex */
function luminance(hex) {
  const [r, g, b] = linear(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The WCAG 2 contrast ratio of two colours, 1 to 21. @param {string} a @param {string} b */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** A colour as CIELAB (D65), as someone with this vision sees it. @param {string} hex @param {Vision} vision @returns {Triple} */
export function seenLab(hex, vision) {
  const [r, g, b] = times(SIMULATIONS[vision], linear(hex)).map((v) => Math.min(1, Math.max(0, v)));
  const f = (/** @type {number} */ t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089;
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** The CIE76 difference of two colours in one vision. @param {string} a @param {string} b @param {Vision} vision */
export function difference(a, b, vision) {
  const q = seenLab(b, vision);
  return Math.hypot(...seenLab(a, vision).map((v, i) => v - q[i]));
}

const round = (/** @type {number} */ v, /** @type {number} */ places) => Number(v.toFixed(places));

/** A #RRGGBB colour as oklch: lightness 0 to 1, chroma, hue in degrees (0 for a grey). @param {string} hex @returns {Triple} */
export function toOklch(hex) {
  const lms = times([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034958, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]], linear(hex)).map(Math.cbrt);
  const [L, a, b] = times([[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]], lms);
  const C = Math.hypot(a, b);
  if (C < 0.0002) return [round(L, 4), 0, 0];
  return [round(L, 4), round(C, 4), round(((Math.atan2(b, a) * 180) / Math.PI + 360) % 360, 2)];
}

/** An oklch colour as #rrggbb, each part clipped to what sRGB holds. @param {Triple} oklch */
export function fromOklch([L, C, H]) {
  const a = C * Math.cos((H * Math.PI) / 180);
  const b = C * Math.sin((H * Math.PI) / 180);
  const lms = times([[1, 0.3963377774, 0.2158037573], [1, -0.1055613458, -0.0638541728], [1, -0.0894841775, -1.291485548]], [L, a, b]).map((v) => v ** 3);
  const out = times([[4.0767416621, -3.3077115913, 0.2309699292], [-1.2684380046, 2.6097574011, -0.3413193965], [-0.0041960863, -0.7034186147, 1.707614701]], lms);
  return `#${out.map((v) => Math.round(Math.min(1, Math.max(0, encode(v))) * 255).toString(16).padStart(2, "0")).join("")}`;
}
