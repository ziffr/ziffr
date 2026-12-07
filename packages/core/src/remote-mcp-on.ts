// Whether this Installation serves the remote MCP Server (GLOSSARY: MCP Server; spec 0023). Pure, and in the core so
// that the app and what the core tells people (a Tip, spec 0091) answer the same.

/** Whether this Installation serves /mcp: `ZIFFR_REMOTE_MCP=1` or `0` decides; unset, it is on where Ziffr is
 * reached over https (ZIFFR_SITE_URL), since assistants and OAuth need that. Never in a demo-only Ziffr: the demo
 * has no Access Keys, so nothing could connect. */
export function remoteMcpEnabled(env: Record<string, string | undefined> = process.env): boolean {
  if (env.ZIFFR_DEMO_ONLY === "1") return false;
  if (env.ZIFFR_REMOTE_MCP === "1") return true;
  if (env.ZIFFR_REMOTE_MCP === "0") return false;
  return /^https:\/\//i.test(env.ZIFFR_SITE_URL ?? "");
}
