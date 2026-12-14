#!/usr/bin/env node
// Writes packages/core/src/method-picker-texts.json: the plain words the picker on the Analysis Canvas shows for each
// Method, taken word for word from the "In everyday words" block of docs/guides/methods.md, so the picker and the Methods
// guide cannot disagree (spec 0041, ticket 16; #2506). Which words may appear is checked by method-picker.test.ts.
//
//   node scripts/method-picker-texts.mjs            rewrites the JSON file
//   node scripts/method-picker-texts.mjs --check    fails when the file differs from what the guide says
import { readFileSync, writeFileSync } from "node:fs";

const GUIDE = new URL("../docs/guides/methods.md", import.meta.url);
const OUT = new URL("../packages/core/src/method-picker-texts.json", import.meta.url);

/** The picker's text for each section of the guide that has the block, as a JSON text. */
export function generate() {
  const out = {};
  for (const section of readFileSync(GUIDE, "utf8").split(/^## /m).slice(1)) {
    const title = section.split("\n")[0].trim();
    const block = section.match(/\*\*In everyday words\.\*\*\n\n([\s\S]*?)\n\n/)?.[1];
    if (!block) continue;
    const lines = (label) => [...block.matchAll(new RegExp(`^- \\*\\*${label}:\\*\\* (.+)$`, "gm"))].map((m) => m[1].trim());
    out[title] = { example: lines("For example")[0], notWhen: lines("Not when"), cannot: lines("It cannot tell you")[0], wrong: lines("It can be wrong")[0] };
  }
  return `${JSON.stringify(out, null, 2)}\n`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const text = generate();
  if (process.argv.includes("--check")) {
    if (readFileSync(OUT, "utf8") !== text) {
      console.error("packages/core/src/method-picker-texts.json is out of date: run node scripts/method-picker-texts.mjs");
      process.exit(1);
    }
    console.log("method-picker-texts.json is up to date.");
  } else {
    writeFileSync(OUT, text);
    console.log("Wrote packages/core/src/method-picker-texts.json");
  }
}
