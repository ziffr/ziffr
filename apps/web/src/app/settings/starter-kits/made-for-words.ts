// What a Pack says it is made for, in words (spec 0073, decision 13; GLOSSARY: Made For). It is the publisher's
// statement, never Ziffr's. Apart from the choice on a draft, so that a preview loads no server action for it.
import type { PackSize } from "@ziffr/pack";

/** What a Pack's preview says about the sizes its publisher checked, or null where the Pack names none. */
export function checkedByPublisher(sizes: readonly PackSize[] | undefined): string | null {
  const named = (["desktop", "phone"] as const).filter((size) => sizes?.includes(size));
  return named.length ? `Checked by the publisher on ${named.join(" and ")}.` : null;
}
