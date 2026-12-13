// The words of the Share panel (GLOSSARY: Share) after a Share is taken away. Pure, so the failed re-read can be tested.
import type { AccessWay, PersonAccess } from "@ziffr/core/access-ways";

/** Said when the ways of access could not be read again: never "no longer sees this", which would be a claim without a check. */
export const COULD_NOT_CHECK = "Could not check who still sees it.";

/** What to tell the sharer after a Share was removed, from the re-read ways (`null` when that read failed). */
export function removalSaid(name: string, personId: string, access: PersonAccess[] | null, wayWords: (w: AccessWay) => string): string {
  if (!access) return COULD_NOT_CHECK;
  const left = access.find((x) => x.personId === personId)?.ways ?? [];
  return left.length ? `${name} still sees this: ${left.map(wayWords).join(", ")}.` : `${name} no longer sees this.`;
}
