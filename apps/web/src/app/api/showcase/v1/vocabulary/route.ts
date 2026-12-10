// GET /api/showcase/v1/vocabulary (spec 0101 decision 13; GLOSSARY: Showcase File): the closed lists a Showcase File may use.
import { showcaseVocabulary } from "@ziffr/core/showcase-api";
import { showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** The lists, with a Showcase Key that holds showcase:read. */
export const GET = showcaseRoute("showcase:read", async (actor) => showcaseJson({ vocabulary: await showcaseVocabulary(actor) }));
