// Made for (GLOSSARY: Made For; spec 0073, decision 13): the sizes of screen a Pack was made for, desktop, phone or
// both, in the manifest's `madeFor`. It is the publisher's own statement: nothing here or in the Marketplace proves it,
// so a reader shows it as theirs. Pure, so a Pack author's tools, the core and the Marketplace hold it to one rule.
// Security: a stranger's value, from a file or a Marketplace listing: only the two known words get through.
import type { Schema } from "./json-check.js";

/** The sizes of screen a Pack can be made for, in the order they are written and shown. */
export const PACK_SIZES = ["desktop", "phone"] as const;

/** One size of screen a Pack is made for. */
export type PackSize = (typeof PACK_SIZES)[number];

/** The oldest Ziffr that reads `madeFor`: an older one refuses the field as unknown, so a Pack that uses it states at
 * least this `ziffr` minimum. */
export const MADE_FOR_SINCE = "0.22";

/** The JSON Schema of one size. */
export const PACK_SIZE_SCHEMA: Schema = { enum: [...PACK_SIZES] };

/** The JSON Schema of the `madeFor` field of a Pack's manifest. That no size is listed twice is checked in
 * `checkMadeFor`. */
export const MADE_FOR_SCHEMA: Schema = {
  type: "array",
  minItems: 1,
  maxItems: PACK_SIZES.length,
  items: PACK_SIZE_SCHEMA,
  description: `The sizes of screen the publisher made the Pack for and says they checked: “desktop”, “phone” or both, none listed twice. A Pack that uses it must state a \`ziffr\` minimum of at least ">=${MADE_FOR_SINCE}", since an older Ziffr refuses the field.`,
};

/** What the schema cannot say about `madeFor`: no size twice. Reports each problem at its path through `at`. */
export function checkMadeFor(sizes: readonly unknown[], at: (path: string, message: string) => void): void {
  sizes.forEach((size, i) => {
    if (typeof size === "string" && sizes.indexOf(size) < i) at(`madeFor[${i}]`, `“${size.slice(0, 40)}” is listed twice.`);
  });
}

/** The sizes of a value a reader does not trust, such as a Marketplace listing: the known ones, each once, in the
 * order of `PACK_SIZES`. Whatever else it holds is dropped. */
export function knownMadeFor(value: unknown): PackSize[] {
  const given: unknown[] = Array.isArray(value) ? value.slice(0, 100) : [];
  return PACK_SIZES.filter((size) => given.includes(size));
}
