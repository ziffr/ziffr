// GET /api/showcase/v1/skill (GLOSSARY: Showcase File, Showcase Key): the current text of the showcase-file skill with its version and tier,
// so `showcase skill print` always shows the newest text without anyone installing the skill again. Two tiers (issue #2812): the basic
// text for any key, the richer Partner text only for a standard key of a Partner (never a pipeline key), and the answer says which it is.
import { showcaseSkillFor } from "@ziffr/core/showcase-skill-tiers";
import { showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** The skill text, its version and tier; fresh every time, never cached by anyone (the richer text is for one Partner). */
// A pipeline key holds only showcase:build and gets the basic text too, so either scope will do.
export const GET = showcaseRoute(["showcase:read", "showcase:build"], async (_actor, _req, _ctx, auth) => showcaseJson(await showcaseSkillFor(auth)));
