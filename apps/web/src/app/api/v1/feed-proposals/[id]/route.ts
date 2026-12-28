// GET /api/v1/feed-proposals/{id} (spec 0142; GLOSSARY: Feed Proposal): where the caller's own proposal stands. It never
// holds a code or a key.
import { feedProposalStatus } from "@ziffr/core/feed-proposals";
import { apiError, json, keyRoute } from "@/lib/api";
import { SITE_URL } from "@/lib/sign-in";
import { ApiFeedProposal } from "../../schemas";
import { inWords } from "../refusals";

/** The status of a proposal made through this key. Another's is not found. */
export const GET = keyRoute<{ params: Promise<{ id: string }> }>("feeds:propose", (actor, _req, ctx) => inWords(async () => {
  const id = Number((await ctx.params).id);
  if (!Number.isSafeInteger(id) || id <= 0) return apiError("not_found", "Not found.");
  return json(ApiFeedProposal.parse(await feedProposalStatus(actor, id, SITE_URL)));
}));
