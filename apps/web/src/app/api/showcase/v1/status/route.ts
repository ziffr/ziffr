// GET /api/showcase/v1/status (spec 0101 decision 17; GLOSSARY: Showcase Partner): which file formats and Runner version this
// server builds, and the Partner's quota of Showcases.
import { showcaseServiceStatus } from "@ziffr/core/showcase-api";
import { showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** What the server builds, with a Showcase Key that holds showcase:read. */
export const GET = showcaseRoute("showcase:read", async (actor) => showcaseJson(await showcaseServiceStatus(actor)));
