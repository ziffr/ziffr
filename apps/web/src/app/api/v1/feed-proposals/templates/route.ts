// GET /api/v1/feed-proposals/templates (spec 0142; GLOSSARY: Feed Proposal): the templates a proposal can name.
import { feedProposalTemplates } from "@ziffr/core/feed-proposals";
import { json, keyRoute } from "@/lib/api";
import { FeedProposalTemplates } from "../../schemas";
import { inWords } from "../refusals";

/** The templates, with the figures each offers. */
export const GET = keyRoute("feeds:propose", (actor) => inWords(async () =>
  json(FeedProposalTemplates.parse({ items: await feedProposalTemplates(actor) }))));
