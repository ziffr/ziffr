// The design tokens' colour rules (spec 0079), computed for light and dark: text reads, graphics can be seen, Good and Bad
// stay apart also without working red or green cones, and each sRGB fallback is the colour its oklch() says.
import tokens from "../tokens.json";
import { colours, group, MODES, type Colour } from "../scripts/build.mjs";
import { contrast, difference, seenLab, toOklch, VISIONS } from "../scripts/colour.mjs";
import { COLOUR_APART, DATA, LEAST, LIGHTNESS_APART, MARKS_ON, pairs, TEXT_ON } from "../scripts/pairs.mjs";

describe.each(MODES)("%s colours", (mode) => {
  const all = colours(tokens, mode);
  const hex = (name: string) => {
    expect(all, `a colour named ${name}`).toHaveProperty([name]);
    return all[name].hex;
  };

  it.each(pairs(TEXT_ON))("%s reads on %s (4.5:1)", (text, ground) => {
    expect(contrast(hex(text), hex(ground))).toBeGreaterThanOrEqual(LEAST.text);
  });
  it("tests every colour made to be written on another", () => {
    const tested = new Set(pairs(TEXT_ON).map(([text]) => text));
    expect(Object.keys(all).filter((name) => name.endsWith("foreground") && !tested.has(name))).toEqual([]);
  });
  it.each(pairs(MARKS_ON))("%s can be seen on %s (3:1)", (mark, ground) => {
    expect(contrast(hex(mark), hex(ground))).toBeGreaterThanOrEqual(LEAST.graphic);
  });
  it.each(DATA)("%s can be told from a card (3:1)", (name) => {
    expect(contrast(hex(name), hex("card"))).toBeGreaterThanOrEqual(LEAST.graphic);
  });
  it("gives every data series a colour of its own", () => {
    expect(new Set(DATA.map(hex)).size).toBe(DATA.length);
  });
  it.each(VISIONS)("keeps Good and Bad apart in lightness (%s)", (vision) => {
    expect(Math.abs(seenLab(hex("good"), vision)[0] - seenLab(hex("bad"), vision)[0])).toBeGreaterThanOrEqual(LIGHTNESS_APART[mode]);
  });
  it("keeps Good and Bad apart in colour without working red or green cones", () => {
    expect(difference(hex("good"), hex("bad"), "deuteranopia")).toBeGreaterThanOrEqual(COLOUR_APART.deuteranopia);
    expect(difference(hex("good"), hex("bad"), "protanopia")).toBeGreaterThanOrEqual(COLOUR_APART.protanopia);
  });
});

// The numbers stay pinned here, so lowering one in pairs.mjs fails.
describe("the bars", () => {
  it("are WCAG's for contrast and are never lowered", () => {
    expect([LEAST, LIGHTNESS_APART, COLOUR_APART]).toEqual([{ text: 4.5, graphic: 3 }, { light: 2, dark: 15 }, { deuteranopia: 20, protanopia: 10 }]);
  });
});

describe("the sRGB fallbacks", () => {
  const ramps = Object.keys(tokens.primitive.color).filter((k) => !k.startsWith("$"));
  const written: [string, Colour][] = [
    ...ramps.flatMap((ramp) => group(tokens, `primitive.color.${ramp}`).map(([step, c]): [string, Colour] => [`${ramp}.${step}`, c])),
    ...MODES.flatMap((mode) => group(tokens, `semantic.shadow.${mode}`).flatMap(([name, layers]) => (layers as { color: Colour }[]).map((l, i): [string, Colour] => [`${mode} shadow ${name} ${i}`, l.color]))),
  ];
  /** An oklch colour as a point in oklab, where distance is difference as seen (about 0.02 is just noticeable). */
  const point = ([l, c, h]: number[]) => [l, c * Math.cos((h * Math.PI) / 180), c * Math.sin((h * Math.PI) / 180)];

  it.each(written)("%s is the colour its oklch() says", (_name, { hex, components }) => {
    const want = toOklch(hex);
    const [a, b] = [point(components), point(want)];
    expect(Math.hypot(...a.map((v, i) => v - b[i])), `${hex} is oklch [${want.join(", ")}]`).toBeLessThan(0.005);
  });
});
