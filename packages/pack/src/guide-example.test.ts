// Holds the documented examples of a Pack with a deck Ziffr makes (GLOSSARY: Pack, Deck Template, Slide Type) to the
// Pack checks: the guide's complete example, and the example inside the PowerPoint prompt, which assistants copy.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DECK_DESIGNS, SLIDE_TYPES } from "./deck-description.js";
import { checkPack } from "./pack.js";

const guide = (name: string) => readFileSync(new URL(`../../../docs/guides/${name}.md`, import.meta.url), "utf8");
const section = guide("packs").split("\n## Decks Ziffr makes")[1]!.split("\n## ")[0]!;
const prompt = guide("powerpoint-to-pack").split("```text\n")[1]!.split("\n```")[0]!;
const listed = SLIDE_TYPES.filter((t) => t !== "about" && t !== "snapshot");

describe("the documented Pack with a deck Ziffr makes", () => {
  it("passes the checks and shows every Slide Type", () => {
    const text = section.split("```json\n")[1]!.split("\n```")[0]!;
    expect(checkPack(text)).toMatchObject({ ok: true });
    const { slides } = (JSON.parse(text) as { contents: { decks: { template: { slides: { type: string }[] } }[] } }).contents.decks[0]!.template;
    expect(new Set(slides.map((s) => s.type))).toEqual(new Set(listed));
  });

  it("names every Slide Type and Deck Design in the guide", () => {
    for (const word of [...listed, ...DECK_DESIGNS]) expect(section).toContain(`\`${word}\``);
  });

  it("the prompt names every Slide Type, and its example makes a Pack that passes", () => {
    for (const type of listed) expect(prompt).toContain(`\n${type}: `);
    const frame = prompt.split("THE PACK\n")[1]!.split("\nThe slug")[0]!;
    const example = JSON.parse(prompt.split('A SHORT EXAMPLE OF "positions" AND "contents"\n')[1]!);
    const filled = frame.replace("<short-slug>", "review").replace(/<[^>"]+>/g, "Review").split('  "positions"')[0]!;
    const pack = JSON.stringify({ ...JSON.parse(`${filled.trimEnd().replace(/,$/, "")}}`), ...example });
    // The frame lists every part the example shows, and the past values stay out of the file.
    for (const part of Object.keys(example.contents)) expect(frame).toContain(`"${part}": [ ... ]`);
    expect(prompt).toContain("STEP 3: PAST VALUES, APART FROM THE PACK");
    expect(checkPack(pack)).toMatchObject({ ok: true });
  });
});
