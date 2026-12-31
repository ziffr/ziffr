// /api/v1/feed/run-address (spec 0149; GLOSSARY: Feed, Feed Key, Run now). POST: a Feed suggests where Ziffr should
// call its automation. Only for Feed Keys; an Owner or Admin accepts it in Ziffr before it is ever called.
import { suggestFeedRunAddress } from "@ziffr/core/feed-run";
import { feedRoute, jsonBody } from "@/lib/api";
import { FeedRunAddress, FeedRunAddressAnswer } from "../../schemas";

/** Stores the suggestion; the answer is the same whether the Feed has an address or not. */
export const POST = feedRoute(async (feed, req) => {
  const { url } = FeedRunAddress.parse(await jsonBody(req, 4 * 1024));
  return Response.json(FeedRunAddressAnswer.parse(await suggestFeedRunAddress(feed, url)));
});
