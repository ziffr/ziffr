// GET and POST /api/v1/feeds (tickets #217, #1733; GLOSSARY: Feed, Feed Key). GET lists the workspace's live Feeds by id
// and name, so a key with metrics:edit can name one as a Submitter: only what the Metric page offers anyone who may
// change a Metric. POST (feeds:write, a program's key of an Owner or Admin) makes a Feed with no key: a key never makes
// keys, a person makes the Feed Key in the app. Not to be confused with /feed, which a Feed Key uses to send its values.
import { createFeedWithKey } from "@ziffr/core/api-feeds";
import { listFeedsWithKey } from "@ziffr/core/api-metrics";
import { json, jsonBody, keyRoute, sensitiveRoute } from "@/lib/api";
import { CreatedFeed, CreateFeed, FeedList } from "../schemas";

/** Lists the live Feeds. */
export const GET = keyRoute("metrics:edit", async (actor) => json(FeedList.parse({ items: await listFeedsWithKey(actor) })));

/** Makes a Feed owned by the key's creator. 201 with its id, name and the note that it has no key yet; 403 for a role that may not; 422 for no name or a limit. */
export const POST = sensitiveRoute("feeds:write", async (actor, req) => {
  const { name } = CreateFeed.parse(await jsonBody(req));
  return json(CreatedFeed.parse(await createFeedWithKey(actor, name)), 201);
});
