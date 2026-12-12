// GET /api/showcase/v1/skill (GLOSSARY: Showcase File, Showcase Key): the current full text of the showcase-file skill with its version,
// so `showcase skill print` always shows the newest text without anyone installing the skill again. Same text for every caller, the
// same words the kit prints for anyone; it needs a Showcase Key that holds showcase:read only so the route is not open to the world.
import { showcaseSkillAnswer } from "@ziffr/core/showcase-api";
import { showcaseRoute } from "@/lib/showcase-api";

/** The skill text and its version; the key's answer may be kept by the caller for five minutes, never by a shared cache. */
export const GET = showcaseRoute("showcase:read", async (actor) => Response.json(showcaseSkillAnswer(actor), { headers: { "cache-control": "private, max-age=300" } }));
