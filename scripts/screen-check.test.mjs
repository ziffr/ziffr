// The screen check (scripts/screen-check.mjs) finds plain controls and literal colours, and its lists only get shorter.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { applyExceptions, areaOf, compare, formatList, isChecked, scanSource, shrink } from "./screen-check.mjs";

const SCREEN = "apps/web/src/app/metrics/page.tsx";
const counts = (path, text) => Object.fromEntries(Object.entries(scanSource(path, text)).map(([what, lines]) => [what, lines.length]));

test("plain controls are found, shared components and the browser's own inputs are not", () => {
  const screen = `export const A = () => <>
    <button type="button">x</button><input /><input type="checkbox" /><select /><textarea></textarea><table />
    <Button /><Input /><Table /><input type="file" /><input type={"hidden"} /><input type="color" />
    {/* <button> */}
    <p>Press the &lt;button&gt;</p>
  </>;`;
  assert.deepEqual(counts(SCREEN, screen), { "<button>": 1, "<input>": 2, "<select>": 1, "<textarea>": 1, "<table>": 1 });
  assert.deepEqual(scanSource(SCREEN, "const a = 1;\nconst b = <button />;"), { "<button>": [2] });
});

test("components/ui may hold plain controls, but no literal colour", () => {
  assert.deepEqual(counts("apps/web/src/components/ui/button.tsx", `const a = <button className="bg-black/10" />;`), { "bg-black": 1 });
});

test("literal colours in strings are found", () => {
  const screen = `const a = { color: "#FFF", fill: "white", shadow: "0 0 4px rgba(0, 0, 0, .2)" };
    const b = <div className={cn("text-[#2457c5] dark:bg-slate-800/50", on && "border-t-white")} style={{ background: \`linear-gradient(#000, \${x}) \` }} />;
    const c = "1px solid oklch(50% 0.1 20)";`;
  assert.deepEqual(counts(SCREEN, screen), {
    "#fff": 1, white: 1, "rgba()": 1, "#2457c5": 1, "bg-slate-800": 1, "border-t-white": 1, "#000": 1, "oklch()": 1,
  });
});

test("numbers of issues, places on a page, comments, prose in JSX and computed colours are not colours", () => {
  const screen = `// the old #fff, see #1234
    const a = "Invoice #1234 and #123";
    const b = { href: "#add", id: "#bad", to: "/audit#cafe" };
    const c = <><a href="#face">Order #fff</a><svg fill="url(#fade)" /><i className="text-muted-foreground bg-good-ground text-white-ish" /></>;
    const d = \`rgb(\${red} 0 0)\`;
    const e = "color-mix(in oklab, var(--ring) 20%, transparent)";
    const f = { color: "var(--good)", label: "black" };
    const g = "https://example.com/#abc";`;
  assert.deepEqual(counts(SCREEN, screen), {});
});

test("a stylesheet's values are read, its comments and selectors are not", () => {
  const css = `/* was #fff */
    #add:hover #bad { color: var(--ink); white-space: pre; }
    .a { color: white; border: 1px solid #ccc; background: oklch(from var(--sidebar) 0.9 0 0) }
    .b { @apply bg-white; }`;
  assert.deepEqual(counts("apps/web/src/app/globals.css", css), { white: 1, "#ccc": 1, "oklch()": 1, "bg-white": 1 });
});

test("tests, sample files' helpers and generated files are left alone", () => {
  assert.equal(isChecked("apps/web/src/components/a.tsx"), true);
  for (const path of ["a.test.tsx", "a.browser.test.ts", "wordmark.generated.ts", "env.d.ts", "notes.md"]) assert.equal(isChecked(path), false, path);
});

test("each area holds its folders, and the rest goes to the last ticket", () => {
  assert.equal(areaOf("apps/web/src/components/alerts.tsx"), "components");
  assert.equal(areaOf("apps/web/src/app/submit/[code]/page.tsx"), "schedule");
  assert.equal(areaOf("apps/web/src/decks/slideshow.tsx"), "decks");
  assert.equal(areaOf("apps/web/src/app/layout.tsx"), "rest");
});

test("permanent exceptions take out only what they name, in the path they name", () => {
  const found = { "a/x.tsx": { "<button>": [1], "#fff": [2], "#000": [3] }, "b.tsx": { "<button>": [1] } };
  assert.deepEqual(applyExceptions(found, [{ path: "a/", allow: ["controls", "#fff"] }]), { "a/x.tsx": { "#000": [3] }, "b.tsx": { "<button>": [1] } });
  assert.deepEqual(applyExceptions(found, [{ path: "a/x.tsx", allow: ["colours"] }])["a/x.tsx"], { "<button>": [1] });
});

test("every exception says where, what and why", () => {
  const exceptions = JSON.parse(readFileSync(new URL("screen-check/exceptions.json", import.meta.url), "utf8"));
  for (const { path, allow, reason } of exceptions) {
    assert.ok(path.startsWith("apps/web/src/") && allow.length > 0 && reason?.trim(), path);
  }
});

test("a new case fails", () => {
  const left = { [SCREEN]: { "<button>": [4, 9] } };
  const { added, gone } = compare(left, { metrics: { [SCREEN]: { "<button>": 1 } } });
  assert.match(added[0], /2 × <button>, 1 listed in scripts\/screen-check\/metrics\.json \(lines 4, 9\)/);
  assert.deepEqual(gone, []);
  assert.equal(compare(left, {}).added.length, 1);
  assert.deepEqual(compare(left, { metrics: { [SCREEN]: { "<button>": 2 } } }), { added: [], gone: [] });
});

test("a listed case that is gone fails and says what to delete", () => {
  const lists = { metrics: { [SCREEN]: { "<button>": 3, "<select>": 1 } } };
  const { added, gone } = compare({ [SCREEN]: { "<button>": [4] } }, lists);
  assert.deepEqual(added, []);
  assert.match(gone[0], /change "<button>": 3 to 1 \(or run node scripts\/screen-check\.mjs --shrink metrics\)/);
  assert.match(gone[1], /delete "<select>": 1/);
});

test("an entry on the wrong area's list counts for nothing", () => {
  const { added, gone } = compare({ [SCREEN]: { "<button>": [4] } }, { settings: { [SCREEN]: { "<button>": 1 } } });
  assert.equal(added.length, 1);
  assert.match(gone[0], /settings\.json.*delete/);
});

test("shrinking only removes: no new entry, no higher count", () => {
  const listed = { [SCREEN]: { "<button>": 3, "<select>": 1, "#fff": 1 }, "apps/web/src/app/metrics/gone.tsx": { "<input>": 2 } };
  const left = { [SCREEN]: { "<button>": [1], "#fff": [2, 3], "<table>": [5] }, "apps/web/src/app/metrics/new.tsx": { "<input>": [1] } };
  assert.deepEqual(shrink("metrics", listed, left), { [SCREEN]: { "<button>": 1, "#fff": 1 } });
});

test("a list is written one line per file, in order", () => {
  assert.equal(
    formatList("metrics", { "b.tsx": { "<table>": 1, "#fff": 2 }, "a.tsx": { "<input>": 1 } }),
    '{\n  "ticket": 1639,\n  "files": {\n    "a.tsx": { "<input>": 1 },\n    "b.tsx": { "#fff": 2, "<table>": 1 }\n  }\n}\n',
  );
  assert.equal(formatList("rest", {}), '{\n  "ticket": 1647,\n  "files": {}\n}\n');
});
