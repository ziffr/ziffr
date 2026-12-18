// The shape of the design tokens (spec 0079): three layers, the names components use, and the spec's light values.
import tokens from "../tokens.json";
import { build, colours, MODES } from "../scripts/build.mjs";
import { fromOklch, toOklch } from "../scripts/colour.mjs";

const SHADCN = [
  "background", "foreground", "card", "card-foreground", "popover", "popover-foreground", "primary", "primary-foreground",
  "secondary", "secondary-foreground", "muted", "muted-foreground", "accent", "accent-foreground", "destructive",
  "destructive-foreground", "border", "input", "ring", "chart-1", "chart-2", "chart-3", "chart-4", "chart-5", "sidebar",
  "sidebar-foreground", "sidebar-primary", "sidebar-primary-foreground", "sidebar-accent", "sidebar-accent-foreground",
  "sidebar-border", "sidebar-ring",
];

describe("tokens.json", () => {
  it("names shadcn's colours, Good and Bad with their grounds, and the same names in light and dark", () => {
    const light = Object.keys(colours(tokens, "light"));
    expect(light).toEqual(expect.arrayContaining([...SHADCN, "good", "good-ground", "bad", "bad-ground", "warn", "warn-ground"]));
    expect(Object.keys(colours(tokens, "dark"))).toEqual(light);
  });
  it("gives semantic and component colours no value of their own, only a primitive's", () => {
    for (const layer of [tokens.semantic.color, tokens.component.color]) {
      for (const mode of MODES) {
        for (const [name, token] of Object.entries(layer[mode])) expect((token as { $value: unknown }).$value, `${mode} ${name}`).toMatch(/^\{primitive\.color\./);
      }
    }
  });
  it("has the light values and corner radii of the spec", () => {
    const hex = Object.fromEntries(Object.entries(colours(tokens, "light")).map(([name, c]) => [name, c.hex]));
    expect(hex).toMatchObject({
      background: "#f4f3ef", card: "#ffffff", popover: "#ffffff", foreground: "#1c1b18", primary: "#1c1b18",
      "primary-foreground": "#f4f3ef", "muted-foreground": "#625f55", border: "#e3e1d9", sidebar: "#1c1b18",
      "sidebar-foreground": "#f4f3ef", "sidebar-accent": "#2c2a25", "sidebar-border": "#3b3930", "sidebar-primary": "#7fa6f0",
      "chart-1": "#2457c5", ring: "#2457c5", destructive: "#b3261e", bad: "#b3261e", "bad-ground": "#fbe7e4",
      good: "#23704a", "good-ground": "#e3f1e9", warn: "#a35200", "warn-ground": "#fcecd8",
    });
    expect(build(tokens)["tokens.css"]).toContain("--radius-card: 12px;\n  --radius-control: 8px;");
  });
});

describe("colour sums", () => {
  it("goes from sRGB to oklch and back to the same colour", () => {
    for (const hex of ["#000000", "#ffffff", "#2457c5", "#b3261e", "#23704a", "#e3ab4f"]) expect(fromOklch(toOklch(hex))).toBe(hex);
  });
});
