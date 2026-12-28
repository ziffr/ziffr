// The route's schema for proposing a Feed (GLOSSARY: Feed Proposal): a Feed's id is "feed-" and a UUID, the form
// `createFeed` gives and list_feeds answers, so the API and the MCP Server (which posts to it) can name one.
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { CreateFeedProposal } from "./schemas";

const body = (feed: unknown) => ({ feed, metrics: [{ metric: "sales" }], template: "t", codeChallenge: "c".repeat(43) });

describe("CreateFeedProposal", () => {
  it("takes an existing Feed by its id, and nothing else as an id", () => {
    const id = `feed-${randomUUID()}`;
    expect(CreateFeedProposal.parse(body({ id })).feed).toEqual({ id });
    for (const bad of [randomUUID(), "feed-x", `${id},a`]) expect(CreateFeedProposal.safeParse(body({ id: bad })).success).toBe(false);
  });
});
