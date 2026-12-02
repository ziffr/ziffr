// Tags are kept in order on the Tags page (spec 0038, ticket #659). A program's key may rename and merge them (spec 0082,
// ticket #1734, scope tags:write, never an assistant's); no API route and no MCP tool deletes a Tag.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { openApiDocument } from "../openapi";

const here = fileURLToPath(new URL(".", import.meta.url));

/** Every route.ts under /api/v1 that is about Tags, as the files' own text. */
function tagRoutes(dir = join(here, ".."), found: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) tagRoutes(p, found);
    else if (n === "route.ts" && /\/tags(\/|$)/.test(p)) found.push(readFileSync(p, "utf8"));
  }
  return found;
}

describe("Tags in the API and the MCP Server", () => {
  it("has the Tag list, rename and merge, and no way to delete a Tag", () => {
    const doc = openApiDocument() as { paths: Record<string, Record<string, unknown>> };
    const tagPaths = Object.entries(doc.paths).filter(([p]) => /tag/i.test(p));
    expect(tagPaths.map(([p, ops]) => [p, Object.keys(ops)])).toEqual([["/tags", ["get"]], ["/tags/rename", ["post"]], ["/tags/merge", ["post"]]]);
    const files = tagRoutes();
    expect(files).toHaveLength(3);
    for (const f of files) expect(f).not.toMatch(/export const (PATCH|PUT|DELETE)|deleteTag/);
  });
  it("lets rename and merge only through the key functions, behind a key-only scope", () => {
    const writes = tagRoutes().filter((f) => /export const POST/.test(f));
    expect(writes).toHaveLength(2);
    for (const f of writes) {
      expect(f).toMatch(/sensitiveRoute\("tags:write"/);
      expect(f).toMatch(/(renameTag|mergeTags)WithKey/);
      expect(f).not.toMatch(/@ziffr\/core\/tags"/);
    }
  });
  it("has rename_tag and merge_tags beside list_tags, and no tool that deletes a Tag", () => {
    const src = readFileSync(join(here, "../../../../../../../packages/mcp/src/server.ts"), "utf8");
    const tools = [...src.matchAll(/server\.registerTool\(\s*"([a-z_]+)"/g)].map((m) => m[1]);
    expect(tools.filter((t) => /tag/.test(t))).toEqual(["list_tags", "rename_tag", "merge_tags"]);
    expect(src).not.toMatch(/deleteTag|delete_tag/);
  });
  it("never lets the core's own keeper functions be called from the API", () => {
    for (const dir of ["../metrics", "../tags"]) {
      const text = readdirSync(join(here, dir), { recursive: true }).filter((f) => /\.ts$/.test(String(f)) && !/test\.ts$/.test(String(f))).map((f) => readFileSync(join(here, dir, String(f)), "utf8")).join("\n");
      expect(text).not.toMatch(/\b(renameTag|mergeTags|deleteTag)\(/);
    }
  });
});
