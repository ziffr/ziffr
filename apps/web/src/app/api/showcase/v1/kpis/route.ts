// GET /api/showcase/v1/kpis?industry=&useType=&function= (GLOSSARY: Showcase File, Showcase Key): numbers usually asked for, to
// propose in a Showcase interview. From a file the operator keeps (core's showcase-kpis.ts); entries only for a Partner's own standard
// key, an empty list for anyone else and where there is no file.
import { readKpiQuery, showcaseKpisFor } from "@ziffr/core/showcase-kpis";
import { showcaseError, showcaseJson, showcaseRoute } from "@/lib/showcase-api";

/** The suggestions that fit the query, best first; never cached. */
// A pipeline key holds only showcase:build and is answered too (with nothing), so either scope will do.
export const GET = showcaseRoute(["showcase:read", "showcase:build"], async (_actor, req, _ctx, auth) => {
  const asked = readKpiQuery(new URL(req.url).searchParams);
  if ("problem" in asked) return showcaseError(400, "bad_query", asked.problem);
  return showcaseJson(await showcaseKpisFor(auth, asked.query));
});
