import "server-only";
// Who acts on a Showcase Partner's screen (GLOSSARY: Showcase Partner, Showcase Builder, Showcase Admin; spec 0101 ticket 13): the
// signed-in person, never a Showcase visitor's made-up person, together with the Partner they say they act for. The Partner's id
// comes from the page or form, so it is only a request: the core looks the person's role in that Partner up again on every call
// (showcase-service.ts `resolve`) and refuses anyone who has none, with the same words as for no Partner.
import { demoOnly } from "./auth";
import { signedInActor } from "./installation";
import type { ShowcaseServiceActor } from "@ziffr/core/showcase-service";

/** The signed-in person acting for the Partner with this id (any text is safe: the core checks it is a Partner of theirs), or null
 * when nobody is signed in or this is the public demo. */
export async function partnerActor(partnerId: unknown): Promise<ShowcaseServiceActor | null> {
  if (demoOnly()) return null;
  const who = await signedInActor();
  return who ? { ...who, partnerId: typeof partnerId === "string" ? partnerId : null } : null;
}
