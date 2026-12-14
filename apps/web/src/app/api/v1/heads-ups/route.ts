// /api/v1/heads-ups (spec 0082, ticket #1732; GLOSSARY: Heads-up): GET lists the Heads-ups the key's creator may be told
// (scope metrics:read): only about Metrics they see, worked out over those alone.
import { listHeadsUpsWithKey } from "@ziffr/core/api-analysis";
import { JUDGEMENT_LINE } from "@ziffr/core/takeaways/judgement-line";
import { json, keyRoute } from "@/lib/api";
import { HeadsUpList } from "../schemas";

/** The Heads-ups, strongest first. */
export const GET = keyRoute("metrics:read", async (actor) => json(HeadsUpList.parse({ items: await listHeadsUpsWithKey(actor), judgement_line: JUDGEMENT_LINE })));
