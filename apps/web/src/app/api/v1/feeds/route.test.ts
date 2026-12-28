// Feeds in the API and the MCP Server (spec 0082, ticket #1733): a program's key may make, rename and delete a Feed, never a
// Feed Key: a key must not make keys. Reads the files, so a route or tool that would reach a key function fails here.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { openApiDocument } from "../openapi";

const here = fileURLToPath(new URL(".", import.meta.url));
const read = (p: string) => readFileSync(join(here, p), "utf8");

describe("Feeds in the API and the MCP Server", () => {
  it("has the list, create, rename and delete, and nothing that makes or revokes a Feed Key", () => {
    const doc = openApiDocument() as { paths: Record<string, Record<string, unknown>> };
    const paths = Object.entries(doc.paths).filter(([p]) => /^\/feeds/.test(p)).map(([p, ops]) => [p, Object.keys(ops).sort()]);
    expect(paths).toEqual([["/feeds", ["get", "post"]], ["/feeds/{id}", ["delete", "patch"]]]);
  });
  it("lets the writes only through the key functions, behind a key-only scope", () => {
    for (const f of [read("route.ts"), read("[id]/route.ts")]) {
      expect(f).not.toMatch(/createFeedKey|revokeFeedKey|@ziffr\/core\/feeds"/);
    }
    expect(read("route.ts")).toMatch(/sensitiveRoute\("feeds:write"[\s\S]*createFeedWithKey/);
    const one = read("[id]/route.ts");
    expect(one).toMatch(/PATCH = sensitiveRoute\("feeds:write"[\s\S]*renameFeedWithKey/);
    expect(one).toMatch(/DELETE = sensitiveRoute\("feeds:write"[\s\S]*deleteFeedWithKey/);
  });
  it("has the Feed tools and the Feed Proposal tools, and no tool that makes a Feed Key", () => {
    const src = read("../../../../../../../packages/mcp/src/server.ts");
    const tools = [...src.matchAll(/server\.registerTool\(\s*"([a-z_]+)"/g)].map((m) => m[1]);
    expect(tools.filter((t) => /feed/.test(t)).sort()).toEqual(["create_feed", "delete_feed", "feed_proposal_status", "list_feed_templates", "list_feeds", "propose_feed", "rename_feed"]);
    expect(src).not.toMatch(/createFeedKey|feed_key/);
  });
});
