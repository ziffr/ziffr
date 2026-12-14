#!/usr/bin/env node
// The `ziffr-showcase-mcp` command (spec 0101 ticket 11): the offline Showcase MCP server over stdio. It needs no key and
// no setting and makes no network call; nothing but the protocol is written to stdout.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createShowcaseMcpServer } from "./mcp-server.js";

try {
  await createShowcaseMcpServer().connect(new StdioServerTransport());
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
