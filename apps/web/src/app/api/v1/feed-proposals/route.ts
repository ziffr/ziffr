// POST /api/v1/feed-proposals (spec 0142; GLOSSARY: Feed Proposal): a program or assistant proposes a Feed. It makes no
// Feed and no key; the person who proposed it confirms on screen.
import { proposeFeed } from "@ziffr/core/feed-proposals";
import { json, jsonBody, keyRoute } from "@/lib/api";
import { SITE_URL } from "@/lib/sign-in";
import { CreateFeedProposal, ApiFeedProposal } from "../schemas";
import { inWords } from "./refusals";

/** Proposes a Feed. 201 with the page where the person confirms. */
export const POST = keyRoute("feeds:propose", (actor, req) => inWords(async () => {
  const input = CreateFeedProposal.parse(await jsonBody(req, 20_000));
  return json(ApiFeedProposal.parse(await proposeFeed(actor, input, SITE_URL)), 201);
}));
