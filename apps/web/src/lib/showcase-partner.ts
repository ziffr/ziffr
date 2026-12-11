import "server-only";
// Who acts on a Showcase Partner's screen (GLOSSARY: Showcase Partner, Showcase Builder, Showcase Admin; spec 0101 ticket 13): the
// person of a Partner session (a one-time link, spec 0101 decision 35) or the signed-in person, never a Showcase visitor's made-up
// person, together with the Partner they act for. In a Partner session the Partner is the session's own, whatever the page or form
// says; otherwise the id is only a request. The core looks the person's role in that Partner up again on every call
// (showcase-service.ts `resolve`) and refuses anyone who has none, with the same words as for no Partner.
import { cookies } from "next/headers";
import { cache } from "react";
import { partnerSessionOf, type PartnerSession } from "@ziffr/core/showcase-partner-signin";
import { demoOnly } from "./auth";
import { signedInActor } from "./installation";
import type { ShowcaseServiceActor } from "@ziffr/core/showcase-service";

/** The Partner session's cookie: a random secret only this app reads, kept by the database as a hash, sent only to the Partner's screen. */
export const PARTNER_COOKIE = "ziffr-showcase-partner";
/** Where the cookie goes: the Partner's screen and nothing else of this app. */
export const PARTNER_COOKIE_PATH = "/showcase/partner";

/** The Partner session this request carries, or null. Asked once per request. */
export const partnerSession = cache(async (): Promise<PartnerSession | null> => {
  if (demoOnly()) return null;
  return partnerSessionOf((await cookies()).get(PARTNER_COOKIE)?.value);
});

/** The person acting for the Partner with this id (any text is safe: the core checks it is a Partner of theirs), or null when nobody
 * is signed in or this is the public demo. A Partner session acts for its own Partner only. */
export async function partnerActor(partnerId: unknown): Promise<ShowcaseServiceActor | null> {
  if (demoOnly()) return null;
  const session = await partnerSession();
  if (session) return { personId: session.personId, partnerId: session.partnerId };
  const who = await signedInActor();
  return who ? { ...who, partnerId: typeof partnerId === "string" ? partnerId : null } : null;
}
