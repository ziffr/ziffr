// The Showcase MCP server (GLOSSARY: Showcase File): exactly three read-only tools, over stdio, that run this package's
// own code on the text a model passes. No key, no network, no database and no folder: it cannot be a route into
// anything (spec 0101 decision 47). Nothing but the protocol is written to stdout.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { MCP_LIST_NAME_CHARS, MCP_TEXT_BYTES, showcaseCheck, showcaseExplain, showcaseVocabulary, type ToolAnswer } from "./mcp-tools.js";

const fileText = z.string().max(MCP_TEXT_BYTES).describe("The whole text of a showcase.json, comments allowed, at most 256 KB.");
const reply = (a: ToolAnswer) => ({ content: [{ type: "text" as const, text: a.text }], isError: a.isError });
const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

/** Makes the server with its three tools; connect it to a transport. */
export function createShowcaseMcpServer(): McpServer {
  const server = new McpServer({ name: "ziffr-showcase", version: "0.1.0" });
  server.registerTool("showcase_check", {
    title: "Check a Showcase File",
    description: "Checks the text of a showcase.json and lists every mistake at once, with its line, the allowed words and a fix, as `showcase check` does. Run it after every change until it says the file is valid. Offline: it builds nothing; a person runs the folder.",
    inputSchema: { text: fileText },
    annotations: readOnly,
  }, ({ text }) => reply(showcaseCheck(text)));
  server.registerTool("showcase_vocabulary", {
    title: "List the words a Showcase File may use",
    description: "Every closed list a file may use (shapes, units, roles, channels, Packs, templates ...), or one list by name. Take words from here; a word that is not in the list is a mistake.",
    inputSchema: { list: z.string().max(MCP_LIST_NAME_CHARS).optional().describe("The name of one list, such as units; leave out for all of them.") },
    annotations: readOnly,
  }, ({ list }) => reply(showcaseVocabulary(list)));
  server.registerTool("showcase_explain", {
    title: "Explain a Showcase File",
    description: "Says in plain words what a valid showcase.json will build: counts, Owners, Shares and the connections a person must make by hand. Read it back against the brief. A file with mistakes gets the mistakes instead. Offline: it builds nothing.",
    inputSchema: { text: fileText },
    annotations: readOnly,
  }, ({ text }) => reply(showcaseExplain(text)));
  return server;
}
