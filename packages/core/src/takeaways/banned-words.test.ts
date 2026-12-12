// The banned-word test (spec 0109, "The banned-word test"): every text a Takeaway, Heads-up or picker entry can show, and the plain-words parts of the
// guides, are scanned against BANNED_WORDS. A failure names the file (or key) and the term. An allow-list holds exact strings, each with its reason.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ENTRIES, WANTS, textsOf } from "../method-picker";
import { BANNED_WORDS } from "./banned-words";
import { LANGUAGES, WORDING } from "./wording";

const ROOT = resolve(__dirname, "../../../..");
/** Hits in `text`, as "where: term in text". A {slot} is a name in code, not a word shown, so it is left out. */
const hits = (where: string, text: string, guide = false): string[] => BANNED_WORDS.filter((b) => b.pattern.test(text.replace(/\{[^}]*\}/g, "")) && !(guide && b.inGuides === false)).map((b) => `${where}: ${b.term} in "${text.slice(0, 90)}"`);

// The Method names shown only in Show the numbers (spec 0109): technical, for people who want them.
const TECHNICAL_KEY = /^numbers-method-/;
// Wording keys that may hold a banned word, each with its reason.
const WORDING_ALLOWED: Record<string, string> = {
  footer: "the one line that says the numbers show no cause (\"not what caused what\"): the spec's claim-words rule names it",
};

describe("the wording tables", () => {
  it("hold no banned word", () => {
    const found: string[] = [];
    for (const lang of LANGUAGES)
      for (const [key, text] of Object.entries(WORDING[lang])) if (!TECHNICAL_KEY.test(key) && !(key in WORDING_ALLOWED)) found.push(...hits(`wording.ts[${lang}] ${key}`, text));
    expect(found).toEqual([]);
  });
});

describe("the method picker texts", () => {
  it("hold no banned word", () => {
    const found: string[] = [];
    for (const e of ENTRIES) {
      const { useWhen, dontUseWhen } = textsOf(e);
      // e.technical is the technical name, shown beside the plain one: not scanned.
      const all = [e.name, e.sentence, useWhen, ...dontUseWhen, ...e.slots.map((s) => s.question), ...e.settings.flatMap((s) => [s.question, s.hint])];
      for (const s of all) found.push(...hits(`method-picker ${e.id}`, s));
    }
    for (const w of WANTS) found.push(...hits(`method-picker want ${w.id}`, w.question));
    expect(found).toEqual([]);
  });
});

/** The lines of a guide outside the sections `skip` names, with code blocks removed. */
function guideLines(file: string, skip: (heading: string) => boolean): string[] {
  const out: string[] = [];
  let heading = "";
  for (const line of readFileSync(resolve(ROOT, file), "utf8").replace(/```[\s\S]*?```/g, "").split("\n")) {
    const h = /^#{1,6}\s+(\S[^\n]*)$/.exec(line);
    if (h) heading = h[1];
    else if (!skip(heading) && line.trim()) out.push(line);
  }
  return out;
}

describe("the guides", () => {
  it("the Analyze chapter, and so the help index entries cut from it, hold no banned word", () => {
    // The help index (apps/web/src/lib/help-index-build.ts) is cut from the user guide chapters, so its text is a part of this one.
    const file = "docs/user-guide/13-analyze.md";
    // Lines allowed to hold a word, by their start, each with its reason.
    const allowed: Record<string, string> = {
      "An **Analysis Recipe** is": "names the functions a recipe author writes (standard deviation, z-score); the page for people who write recipes",
    };
    const lines = guideLines(file, () => false).filter((l) => !Object.keys(allowed).some((start) => l.startsWith(start)));
    expect(lines.flatMap((l) => hits(file, l, true))).toEqual([]);
  });
  it("Reading a Takeaway holds no banned word, apart from the section on what a Takeaway never says", () => {
    const file = "docs/guides/reading-a-takeaway.md";
    expect(guideLines(file, (h) => /never says/i.test(h)).flatMap((l) => hits(file, l, true))).toEqual([]);
  });
});
