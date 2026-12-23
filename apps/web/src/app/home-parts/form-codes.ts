// GLOSSARY: Submission Form. The signed-in person's own form link codes for Home and the Schedule. A file of its own,
// so that a page that needs only the codes does not load the browser code of every Home section.
import type { Actor } from "@ziffr/core/actor";
import { ownFormCodes } from "@ziffr/core/schedule";
import type { WaitingForYou } from "@ziffr/core/waiting-for-you";

/** The signed-in person's own form link codes, for the rows that ask for one number: "Give it" goes straight to the form.
 * A row where the person stands in goes through its path, which resolves whose form is meant. */
export async function codesFor(actor: Actor, rows: WaitingForYou["rows"]): Promise<Record<string, string>> {
  const single = rows.filter((r) => r.kind === "values" && r.numbers.length === 1 && r.items === 1 && !r.standingInFor).map((r) => r.numbers[0].slug);
  return Object.fromEntries(single.length ? await ownFormCodes(actor, single).catch(() => new Map<string, string>()) : []);
}
