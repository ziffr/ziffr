// The consent sentence of "stay in touch" (spec 0099, "Purposes and consent"). The server holds the exact words and a version id;
// the widget shows what the service sends and returns the id, so a visitor can only consent to the sentence the server stores.
import { readFileSync } from "node:fs";

/** The sentence a visitor ticks, its version id and the privacy notice it links to. */
export interface Consent { id: string; text: string; privacyUrl: string }

let cached: Consent | undefined;
/** Reads content/consent.json once; throws when it is missing or malformed, so a broken file stops the service at start, not at the first lead. */
export function currentConsent(): Consent {
  if (cached) return cached;
  const c = JSON.parse(readFileSync(new URL("../content/consent.json", import.meta.url), "utf8")) as Partial<Consent>;
  if (typeof c.id !== "string" || !/^[\w.-]{1,40}$/.test(c.id) || typeof c.text !== "string" || c.text.length < 10 || c.text.length > 300 || typeof c.privacyUrl !== "string" || !c.privacyUrl.startsWith("https://")) {
    throw new Error("content/consent.json must have id, text and an https privacyUrl");
  }
  cached = { id: c.id, text: c.text, privacyUrl: c.privacyUrl };
  return cached;
}
