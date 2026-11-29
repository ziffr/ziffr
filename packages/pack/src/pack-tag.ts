// Pack Tags (GLOSSARY: Pack Tag; spec 0072): up to five words a publisher gives a Pack so people can find it, in the
// manifest's `tags`. Not a Tag, which a Workspace puts on its Metrics (tag-names.ts; a Pack carries those entry by
// entry). Pure, so a Pack author's tools, the core and the Marketplace hold a Pack Tag to the same rules.
// Security: Pack Tags are a stranger's words, from a file, a form or a Marketplace listing: only letters, digits,
// spaces and hyphens get through (no markup, no web address, no invisible character), a few short ones. They are shown
// as plain text and compared as whole texts, never joined into a query.
import { checkSchema, type Schema } from "./json-check.js";

/** How many Pack Tags a Pack may have, and how many characters each. */
export const PACK_TAG_LIMITS = { tags: 5, min: 2, max: 24 } as const;

/** The oldest Ziffr that reads Pack Tags: an older one refuses the field as unknown, so a Pack that uses it states at
 * least this `ziffr` minimum. */
export const TAGS_SINCE = "0.22";

// A character that is seen: some letters and marks are drawn as nothing, and would make two tags that look alike differ.
const SEEN = "(?!\\p{Default_Ignorable_Code_Point})";

/** The JSON Schema of one Pack Tag. */
export const PACK_TAG_SCHEMA: Schema = {
  type: "string",
  minLength: PACK_TAG_LIMITS.min,
  maxLength: PACK_TAG_LIMITS.max,
  // No four combining marks in a row: a pile of them is drawn as one tall character that spills over the lines nearby.
  pattern: `^(?!.*  )(?!.* $)(?!.*\\p{M}{4})${SEEN}[\\p{L}\\p{Nd}](?:${SEEN}[\\p{L}\\p{M}\\p{Nd} \\-])*$`,
  description: "letters, digits, spaces and hyphens, beginning with a letter or digit, with no space at the end, never two in a row and never four combining marks in a row",
};

/** The JSON Schema of the `tags` field of a Pack's manifest. That no tag is listed twice, ignoring capitals, is checked
 * in `checkPackTags`. */
export const PACK_TAGS_SCHEMA: Schema = {
  type: "array",
  minItems: 1,
  maxItems: PACK_TAG_LIMITS.tags,
  items: PACK_TAG_SCHEMA,
  description: `Pack Tags: words that help people find the Pack, 1 to ${PACK_TAG_LIMITS.tags}, each ${PACK_TAG_LIMITS.min} to ${PACK_TAG_LIMITS.max} characters, none listed twice (capitals are ignored). A Pack that uses it must state a \`ziffr\` minimum of at least ">=${TAGS_SINCE}", since an older Ziffr refuses the field.`,
};

/** What two Pack Tags are compared by: capitals, and the two ways of writing an accented letter, make no difference. */
export const packTagKey = (tag: string): string => tag.normalize("NFC").toLowerCase();

/** Whether a value, from anywhere, is a Pack Tag. */
export const isPackTag = (value: unknown): value is string => checkSchema(PACK_TAG_SCHEMA, value).length === 0;

/** What the schema cannot say about `tags`: no tag twice. Reports each problem at its path through `at`. */
export function checkPackTags(tags: readonly unknown[], at: (path: string, message: string) => void): void {
  const seen = new Set<string>();
  tags.forEach((t, i) => {
    if (typeof t !== "string") return;
    const key = packTagKey(t);
    if (seen.has(key)) at(`tags[${i}]`, `“${t.slice(0, 40)}” is listed twice; capitals make no difference.`);
    seen.add(key);
  });
}

/** The Pack Tags of a value a reader does not trust, such as a Marketplace listing: the well-formed ones, each once, at
 * most as many as a Pack may have. Whatever else it holds is dropped. */
export function knownPackTags(value: unknown): string[] {
  const kept = new Map<string, string>();
  for (const t of Array.isArray(value) ? value.slice(0, 100) : []) {
    if (kept.size === PACK_TAG_LIMITS.tags) break;
    if (isPackTag(t) && !kept.has(packTagKey(t))) kept.set(packTagKey(t), t);
  }
  return [...kept.values()];
}

/** What a person typed into a Tags field, as the manifest holds it: split at commas, spaces tidied, empty entries and
 * repeats left out. What breaks a rule stays in, so the check names it; the lengths here only bound the work. */
export function typedPackTags(typed: unknown): string[] {
  const text = (Array.isArray(typed) ? typed.slice(0, 20).map(String).join(",") : typeof typed === "string" ? typed : "").slice(0, 600);
  const kept = new Map<string, string>();
  for (const part of text.split(/[,，、\n]/)) {
    const tag = part.replace(/\s+/g, " ").trim().normalize("NFC");
    if (tag && !kept.has(packTagKey(tag))) kept.set(packTagKey(tag), tag);
  }
  return [...kept.values()];
}
