// What ziffr.pack/5 adds for a Pack's set-up (spec 0068, amendment 2026-12-09; GLOSSARY: Pack, Feed, Feed Key): `setUp.next`,
// one to five steps for the person to finish outside Ziffr once the Pack is set up, such as a file to copy into a
// repository. The field, its limits and the rules a schema cannot say.
// Security: a Pack is untrusted input and these steps are shown to people as the Pack's author's words. A step's `text`
// is plain text (no markup, no web address, no brackets) and may hold only the three Placeholders below; its `link` is an
// https address shown in full, never opened for the person; its `copy` is text to copy, shown as text and never run, sent
// or stored anywhere. A Feed Key is never part of a Pack: `{feedKey}` is only a place Ziffr fills when the person is shown
// the step, and a Pack may use it only when it declares a Feed. The check for words aimed at assistants reads every text.
import { APP_REFUSED, textWithPlaceholders } from "./file-text.js";
import type { Schema } from "./json-check.js";
import type { Pack } from "./pack.js";
import type { PackNextStep } from "./set-up.js";

/** The first release that reads ziffr.pack/5: a Pack of that format states a `ziffr` minimum of this or later. */
export const NEXT_SINCE = "0.34";

/** The limits of `setUp.next`. */
export const PACK_NEXT_LIMITS = { steps: 5, text: 140, link: 200, copy: 2000 } as const;

/** The words in braces Ziffr fills in a step's `text` and `copy`, and nothing else does: the Feed Key made for the person
 * when they see the step, the address a Feed sends to, and the name of their Workspace. */
export const PACK_NEXT_PLACEHOLDERS = ["feedKey", "feedUrl", "workspaceName"] as const;
/** One of them. */
export type PackNextPlaceholder = (typeof PACK_NEXT_PLACEHOLDERS)[number];

const L = PACK_NEXT_LIMITS;
const KNOWN: ReadonlySet<string> = new Set(PACK_NEXT_PLACEHOLDERS);
const NAMES = PACK_NEXT_PLACEHOLDERS.map((n) => `{${n}}`).join(", ");

// Text to copy: any printable characters, line breaks and tabs (a file needs them), but never a control character, a
// character that reverses the direction of text or hides, or a line separator. It is drawn as text.
const COPY = `^(?:[^${APP_REFUSED}]|[\\n\\t])*$`;

/** The field `setUp.next` of schema /5; `address` is the https-only address schema of the format. */
export const nextField = (address: Schema): Schema => ({
  type: "array",
  minItems: 1,
  maxItems: L.steps,
  description: `What the person does to finish outside Ziffr, one to ${L.steps} steps shown under “To finish, do this” after the set-up. They are shown as the Pack's author's words.`,
  items: {
    type: "object",
    description: "One step: a sentence, and optionally a page that helps and text to copy.",
    properties: {
      text: { ...textWithPlaceholders(L.text, PACK_NEXT_PLACEHOLDERS, `plain text, without markup or web addresses; only the Placeholders ${NAMES} are allowed`), minLength: 1 },
      link: { ...address, maxLength: L.link, description: "an https address, such as “https://example.com/help”, shown in full and opened only by the person's own click" },
      copy: { type: "string", minLength: 1, maxLength: L.copy, pattern: COPY, description: `text to copy, such as a file or a command, without control characters or characters that reverse its direction; shown as text, never run or sent. The Placeholders ${NAMES} are filled; other braces stay as written` },
    },
    required: ["text"],
    additionalProperties: false,
  },
});

const BRACES = /\{([^{}\s]*)\}/g;
/** Whether a text holds something a person can read: a letter or a digit that shows. */
const readable = (words: string) => /[\p{L}\p{N}]/u.test(words.replace(/\p{Default_Ignorable_Code_Point}/gu, ""));

/** Whether a Pack declares a Feed: a Metric Catalog entry whose number another system sends, or a template that fills
 * entries through a Feed. Only then may a step use `{feedKey}`. */
export function packDeclaresFeed(p: Pick<Pack, "feeds" | "contents">): boolean {
  return (p.feeds?.length ?? 0) > 0 || (p.contents.metrics ?? []).some((m) => m.comesFrom?.by === "system");
}

/** The keys of the Metric Catalog entries a Pack feeds from outside: those a system sends and those a template fills. */
export function fedEntryKeys(p: Pick<Pack, "feeds" | "contents">): string[] {
  const keys = new Set((p.contents.metrics ?? []).filter((m) => m.comesFrom?.by === "system").map((m) => m.key));
  for (const f of p.feeds ?? []) for (const k of f.fills) keys.add(k);
  return [...keys];
}

/** Fills the Placeholders of a step's text. Only the three known words are replaced, each from `values`, in one pass over
 * the text as the Pack wrote it: a value that itself holds braces is never read again. */
export function fillNext(words: string, values: Partial<Record<PackNextPlaceholder, string>>): string {
  return words.replace(BRACES, (whole, name: string) => (KNOWN.has(name) && values[name as PackNextPlaceholder] !== undefined ? values[name as PackNextPlaceholder]! : whole));
}

/** Whether a step's texts use `{feedKey}`. */
export const usesFeedKey = (steps: readonly PackNextStep[]): boolean => steps.some((s) => /\{feedKey\}/.test(s.text) || (s.copy !== undefined && /\{feedKey\}/.test(s.copy)));

/** What the schema cannot say of `setUp.next`: text that holds no words, a `copy` that holds nothing but space, and
 * Placeholders the Pack may not use (`{feedKey}` without a Feed). The format and the `ziffr` minimum are held by schema /5
 * and `meaning()` like any other format's. */
export function checkNext(p: Pack, at: (path: string, message: string) => void): void {
  const next = p.setUp?.next;
  if (next === undefined) return;
  const feed = packDeclaresFeed(p);
  next.forEach((step, i) => {
    const here = `setUp.next[${i}]`;
    if (!readable(step.text.replace(BRACES, ""))) at(`${here}.text`, "holds no words.");
    if (step.copy !== undefined && step.copy.trim() === "") at(`${here}.copy`, "holds nothing to copy.");
    for (const field of ["text", "copy"] as const) {
      const seen = new Set<string>();
      for (const [, name] of (step[field] ?? "").matchAll(BRACES)) {
        if (seen.has(name)) continue;
        seen.add(name);
        if (!KNOWN.has(name)) at(`${here}.${field}`, `holds {${name}}, which Ziffr does not fill: only ${NAMES} are filled.`);
        else if (name === "feedKey" && !feed) at(`${here}.${field}`, "uses {feedKey}, but the Pack declares no Feed: mark a Metric Catalog entry “comesFrom” “system”, or name a Feed template in “feeds”.");
      }
    }
  });
}
