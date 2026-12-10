// GET /api/showcase/v1/showcases (spec 0101 decision 13; GLOSSARY: Showcase Partner): the Partner's own Showcases and its quota.
// A key limited to one Showcase sees that one only; another Partner's Showcases are never there.
import { listShowcasesWithQuota } from "@ziffr/core/showcase-api";
import { showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** The Showcases, with a Showcase Key that holds showcase:read. */
export const GET = showcaseRoute("showcase:read", async (actor) => showcaseJson(await listShowcasesWithQuota(actor)));
