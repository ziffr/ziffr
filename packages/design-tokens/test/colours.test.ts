// The design tokens' colour rules (spec 0079), computed for light and dark: text reads, graphics can be seen, Good and Bad
// stay apart also without working red or green cones, and each sRGB fallback is the colour its oklch() says.
import tokens from "../tokens.json";
import { colours, group, MODES, type Colour } from "../scripts/build.mjs";
import { contrast, difference, seenLab, toOklch, VISIONS } from "../scripts/colour.mjs";

/** Every ground, with the colours that are written on it as text. */
const TEXT_ON: Record<string, string[]> = {
  background: ["foreground", "muted-foreground", "destructive", "good", "bad", "ring"],
  card: ["card-foreground", "foreground", "muted-foreground", "destructive", "good", "bad", "ring"],
  popover: ["popover-foreground", "muted-foreground", "destructive", "good", "bad", "ring"],
  primary: ["primary-foreground"],
  secondary: ["secondary-foreground", "muted-foreground"],
  muted: ["foreground", "muted-foreground"],
  accent: ["accent-foreground", "muted-foreground"],
  destructive: ["destructive-foreground"],
  sidebar: ["sidebar-foreground", "sidebar-primary"],
  "sidebar-primary": ["sidebar-primary-foreground"],
  "sidebar-accent": ["sidebar-accent-foreground", "sidebar-foreground", "sidebar-primary"],
  "good-ground": ["good", "foreground"],
  "bad-ground": ["bad", "foreground"],
  "target-band": ["foreground"],
  "slide-soft": ["foreground"],
};
/** Edges and focus marks that must be seen against their ground (WCAG 1.4.11). */
const MARKS_ON: Record<string, string[]> = { background: ["input", "ring"], card: ["input", "ring"], popover: ["input", "ring"], sidebar: ["sidebar-ring"] };
const DATA = ["chart-1", "chart-2", "chart-3", "chart-4", "chart-5"];
/** The least difference in CIELAB lightness between Good and Bad. The light values are the spec's, which sit close in
 * lightness for normal sight (about 2) and further apart for red-green colour blindness; the dark set is drawn further apart. */
const LIGHTNESS_APART = { light: 2, dark: 15 };

const pairs = (table: Record<string, string[]>) => Object.entries(table).flatMap(([ground, on]) => on.map((c) => [c, ground]));

describe.each(MODES)("%s colours", (mode) => {
  const all = colours(tokens, mode);
  const hex = (name: string) => {
    expect(all, `a colour named ${name}`).toHaveProperty([name]);
    return all[name].hex;
  };

  it.each(pairs(TEXT_ON))("%s reads on %s (4.5:1)", (text, ground) => {
    expect(contrast(hex(text), hex(ground))).toBeGreaterThanOrEqual(4.5);
  });
  it("tests every colour made to be written on another", () => {
    const tested = new Set(pairs(TEXT_ON).map(([text]) => text));
    expect(Object.keys(all).filter((name) => name.endsWith("foreground") && !tested.has(name))).toEqual([]);
  });
  it.each(pairs(MARKS_ON))("%s can be seen on %s (3:1)", (mark, ground) => {
    expect(contrast(hex(mark), hex(ground))).toBeGreaterThanOrEqual(3);
  });
  it.each(DATA)("%s can be told from a card (3:1)", (name) => {
    expect(contrast(hex(name), hex("card"))).toBeGreaterThanOrEqual(3);
  });
  it("gives every data series a colour of its own", () => {
    expect(new Set(DATA.map(hex)).size).toBe(DATA.length);
  });
  it.each(VISIONS)("keeps Good and Bad apart in lightness (%s)", (vision) => {
    expect(Math.abs(seenLab(hex("good"), vision)[0] - seenLab(hex("bad"), vision)[0])).toBeGreaterThanOrEqual(LIGHTNESS_APART[mode]);
  });
  // The bars of the Standard Theme checks in @ziffr/core.
  it("keeps Good and Bad apart in colour without working red or green cones", () => {
    expect(difference(hex("good"), hex("bad"), "deuteranopia")).toBeGreaterThanOrEqual(20);
    expect(difference(hex("good"), hex("bad"), "protanopia")).toBeGreaterThanOrEqual(10);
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
