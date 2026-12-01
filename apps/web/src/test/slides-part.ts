// One part of the slide check (spec 0069; GLOSSARY: Deck Design): CI runs the check in several jobs side by side, each
// with its share of the designs (.github/workflows/ci.yml, ZIFFR_SLIDES_PART). Without it the check runs whole.

/** Which part of how many, counted from 1. */
export type SlidesPart = { part: number; parts: number };

/** Reads "2/3". Unset: the whole check. Anything else is refused, so a mistake cannot leave designs unchecked. */
export function slidesPart(value: string | undefined): SlidesPart {
  if (!value) return { part: 1, parts: 1 };
  const [, part, parts] = /^([1-9]\d?)\/([1-9]\d?)$/.exec(value) ?? [];
  if (!part || Number(part) > Number(parts)) throw new Error(`ZIFFR_SLIDES_PART is "${value}", not a part such as 2/3.`);
  return { part: Number(part), parts: Number(parts) };
}

/** This part's share of a list: every item falls in exactly one part. */
export function inPart<T>(items: T[], { part, parts }: SlidesPart): T[] {
  return items.filter((_, i) => i % parts === part - 1);
}
