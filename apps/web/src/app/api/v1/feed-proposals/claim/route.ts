// POST /api/v1/feed-proposals/claim (spec 0142; GLOSSARY: Feed Proposal): the stack helper exchanges the one-time code and
// its verifier for a keyless template and, separately, the Feed Key. No Access Key and no assistant token: a request
// that carries an Authorization header is refused. Never cached; every failure answers the same.
import { claimFeedProposal, FeedClaimRefused } from "@ziffr/core/feed-proposals";
import { connectingAddress } from "@ziffr/core/installation-address";
import { ApiError, apiError, json, jsonBody } from "@/lib/api";
import { SITE_URL } from "@/lib/sign-in";
import { ClaimFeedProposal } from "../../schemas";

export const dynamic = "force-dynamic";

/** Claims a confirmed proposal. */
export const POST = async (req: Request): Promise<Response> => {
  const failed = () => apiError("unprocessable", new FeedClaimRefused().message);
  try {
    if (req.headers.has("authorization")) return failed();
    const input = ClaimFeedProposal.safeParse(await jsonBody(req, 4096));
    if (!input.success) return failed();
    return json(await claimFeedProposal(input.data, connectingAddress(req.headers), SITE_URL));
  } catch (e) {
    // The same answer for every refusal and fault, and nothing of the request in a log.
    if (e instanceof FeedClaimRefused || e instanceof ApiError) return failed();
    console.error("A Feed claim could not be answered:", e instanceof Error ? e.name : "unknown");
    return failed();
  }
};
