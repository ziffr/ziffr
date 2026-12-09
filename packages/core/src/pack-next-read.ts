// The steps to finish outside Ziffr that a Pack declares (GLOSSARY: Pack, Feed Key; spec 0068, amendment 2026-12-09), read
// from what an install keeps, and filled for the person.
// Security: a stored row is not trusted: every step is held to the format's own schema again, so a step that is not plain
// text, whose link is not https, or that is too long is left out. Filling happens on the server, and a Feed Key is only
// ever put into the text that is returned to the person's browser once: nothing here stores or logs it.
import { ADDRESS } from "@ziffr/pack/pack";
import { checkSchema } from "@ziffr/pack/json-check";
import { fillNext, nextField, PACK_NEXT_LIMITS, type PackNextPlaceholder } from "@ziffr/pack/pack-next";
import type { PackNextStep } from "@ziffr/pack/set-up";

const STEP = nextField(ADDRESS).items!;

/** The steps of a stored `setUp.next`, at most five, each checked again; a step that does not pass is left out. */
export function nextSteps(raw: unknown): PackNextStep[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const steps = raw.slice(0, PACK_NEXT_LIMITS.steps).filter((s) => checkSchema(STEP, s).length === 0) as PackNextStep[];
  return steps.length ? steps.map(({ text, link, copy }) => ({ text, ...(link !== undefined ? { link } : {}), ...(copy !== undefined ? { copy } : {}) })) : undefined;
}

/** The steps with their Placeholders filled; the link is never filled. */
export const filledSteps = (steps: readonly PackNextStep[], values: Partial<Record<PackNextPlaceholder, string>>): PackNextStep[] =>
  steps.map((s) => ({ text: fillNext(s.text, values), ...(s.link !== undefined ? { link: s.link } : {}), ...(s.copy !== undefined ? { copy: fillNext(s.copy, values) } : {}) }));
