// The generated files: current with tokens.json (so CI notices a stale or hand-edited one), and fit for their readers.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import tokens from "../tokens.json";
import { build, colours, MODES } from "../scripts/build.mjs";
import { EMAIL_COLOURS, EMAIL_FONT_STACK } from "../generated/email";

const root = path.join(__dirname, "..");
const out = path.join(root, "generated");
const files = build(tokens);

describe("generated files", () => {
  it.each(Object.keys(files))("%s is current: run `pnpm --filter @ziffr/design-tokens generate`", (name) => {
    expect(readFileSync(path.join(out, name), "utf8")).toBe(files[name]);
  });
  it("holds nothing the generator does not write", () => {
    const there = readdirSync(out, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(out, path.join(e.parentPath, e.name)));
    expect(there.sort()).toEqual(Object.keys(files).sort());
  });
  // "--" inside an XML comment makes the whole file invalid, so a browser shows no picture.
  it("holds pictures a browser can read", () => {
    for (const [name, text] of Object.entries(files).filter(([n]) => n.endsWith(".svg"))) for (const [, comment] of text.matchAll(/<!--([\s\S]*?)-->/g)) expect(comment, name).not.toContain("--");
  });
  it("passes the check the quick checks run", () => {
    expect(execFileSync("node", [path.join(root, "scripts/generate.mjs"), "--check"], { encoding: "utf8" })).toContain("up to date");
  });
});

describe("tokens.css", () => {
  const css = files["tokens.css"];
  const [hex, oklch] = css.split("@supports (color: oklch(0% 0 0))");
  const declared = (text: string, name: string) => text.split(`  --${name}: `).length - 1;

  it("declares every colour for light, dark and the device's choice, as sRGB and again as oklch()", () => {
    for (const name of Object.keys(colours(tokens, "light"))) expect([declared(hex, name), declared(oklch, name)], name).toEqual([3, 3]);
  });
  it("uses oklch() only where the browser is asked whether it reads it", () => {
    expect(hex).not.toMatch(/oklch\(\d/);
    expect(oklch).not.toMatch(/#[0-9a-f]{6}/);
  });
  it("follows the Appearance on the root element", () => {
    for (const part of [hex, oklch]) {
      expect(part).toContain(':root[data-appearance="dark"] {');
      expect(part).toContain("@media (prefers-color-scheme: dark) {");
      expect(part).toContain(':root[data-appearance="system"] {');
    }
  });
  it("names no primitive", () => {
    expect(css).not.toMatch(/--(stone|blue|red|green|amber|violet|teal|white|black)\b/);
  });
});

describe("email values", () => {
  it("are plain sRGB hex and fonts a mail client has", () => {
    for (const mode of MODES) for (const [name, value] of Object.entries(EMAIL_COLOURS[mode])) expect(value, `${mode} ${name}`).toMatch(/^#[0-9a-f]{6}$/);
    expect(EMAIL_FONT_STACK).not.toMatch(/Inter|var\(|"/);
    expect(EMAIL_FONT_STACK.endsWith("sans-serif")).toBe(true);
  });
});
