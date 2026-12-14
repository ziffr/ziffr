// The offline Showcase MCP server (spec 0101 ticket 11, GLOSSARY: Showcase File): it starts and answers its three tools
// over stdio with no key and no network, and nothing it loads can reach a network or a database.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MCP_TEXT_BYTES, showcaseCheck, showcaseExplain, showcaseVocabulary } from "./mcp-tools.js";
import { run } from "./run.js";

const here = dirname(fileURLToPath(import.meta.url));
const pkg = join(here, "..");
const build = join(pkg, "dist", "mcp-test");
const fund = readFileSync(join(here, "..", "..", "..", "docs", "guides", "examples", "showcases", "fund", "showcase.json"), "utf8");

describe("the offline tools (no server)", () => {
  it("check says what `showcase check` says, with the file named showcase.json", () => {
    expect(showcaseCheck(fund)).toEqual({ text: "showcase.json is a valid Showcase File.", isError: false });
    const bad = showcaseCheck('{"format": "ziffr.showcase/1", "workspaces": 3}');
    expect(bad.isError).toBe(false);
    expect(bad.text).toMatch(/^showcase\.json/);
    expect(bad.text).toMatch(/\d+ mistakes?\.$/);
  });
  it("explain says what a clean file builds, and sends a bad one back to the mistakes", () => {
    expect(showcaseExplain(fund).text.length).toBeGreaterThan(200);
    expect(showcaseExplain("{").text).toContain("cannot be explained yet");
  });
  it("vocabulary lists everything, or one list by name, and nothing else", () => {
    expect(showcaseVocabulary().text).toContain("units: number, currency");
    expect(showcaseVocabulary("Units").text).toBe("units: number, currency, percent, days, months, hours, multiple, people");
    expect(showcaseVocabulary("../../etc/passwd").isError).toBe(true);
    expect(showcaseVocabulary(42).isError).toBe(true);
  });
  it("refuses what is not a string and what is too big, before reading it", () => {
    for (const bad of [undefined, null, 5, {}, ["x"]]) {
      expect(showcaseCheck(bad).isError).toBe(true);
      expect(showcaseExplain(bad).isError).toBe(true);
    }
    const big = "x".repeat(MCP_TEXT_BYTES + 1);
    expect(showcaseCheck(big).isError).toBe(true);
    expect(showcaseExplain(big).isError).toBe(true);
  });
  it("never reads a path it is given", () => {
    const answer = showcaseCheck("/etc/passwd");
    expect(answer.text).toContain("not valid JSON");
  });
  it("uses the words of the command", () => {
    const text = '{"format": "ziffr.showcase/1", "workspaces": 3}';
    const dir = mkdtempSync(join(tmpdir(), "showcase-mcp-"));
    writeFileSync(join(dir, "showcase.json"), text);
    const viaCommand = run(["check", dir]).out.join("\n").replaceAll(`${dir}/showcase.json`, "showcase.json");
    rmSync(dir, { recursive: true });
    expect(showcaseCheck(text).text).toBe(viaCommand);
  });
});

describe("the server over stdio", () => {
  // The build is a throwaway under the ignored dist/ folder; removed so the linter never reads it.
  afterAll(() => rmSync(build, { recursive: true, force: true }));
  beforeAll(() => {
    const r = spawnSync("pnpm", ["exec", "tsc", "-p", "tsconfig.build.json", "--outDir", build], { cwd: pkg, encoding: "utf8" });
    expect(r.status, r.stdout + r.stderr).toBe(0);
  }, 180_000);

  it("starts with an empty environment, lists exactly three tools and answers each", async () => {
    expect(existsSync(join(build, "mcp.js"))).toBe(true);
    // Only PATH-less Node: no key, no URL, nothing from the shell of the person.
    const transport = new StdioClientTransport({ command: process.execPath, args: [join(build, "mcp.js")], env: {}, stderr: "pipe" });
    const client = new Client({ name: "test", version: "1" });
    await client.connect(transport);
    try {
      const tools = (await client.listTools()).tools.map((t) => t.name).sort();
      expect(tools).toEqual(["showcase_check", "showcase_explain", "showcase_vocabulary"]);
      const text = (r: unknown) => ((r as { content: { text: string }[] }).content[0]?.text ?? "");
      expect(text(await client.callTool({ name: "showcase_check", arguments: { text: fund } }))).toBe("showcase.json is a valid Showcase File.");
      expect(text(await client.callTool({ name: "showcase_explain", arguments: { text: fund } })).length).toBeGreaterThan(200);
      expect(text(await client.callTool({ name: "showcase_vocabulary", arguments: { list: "units" } }))).toContain("units: number");
      const refused = await client.callTool({ name: "showcase_check", arguments: { text: 5 } }).catch((e: Error) => e);
      expect(refused instanceof Error || (refused as { isError?: boolean }).isError === true).toBe(true);
    } finally {
      await client.close();
    }
  }, 60_000);
});

/** Every relative file the entry loads, and every other module name it imports, read from the source text. */
function importGraph(entry: string): { files: string[]; others: Set<string> } {
  const files: string[] = [];
  const others = new Set<string>();
  const queue = [entry];
  while (queue.length) {
    const file = queue.pop()!;
    if (files.includes(file)) continue;
    files.push(file);
    const source = readFileSync(file, "utf8");
    const specs = [...source.matchAll(/(?:^|\n)\s*(?:import|export)\s[^;]*?from\s+["']([^"']+)["']/g), ...source.matchAll(/(?:^|\n)\s*import\s+["']([^"']+)["']/g), ...source.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g), ...source.matchAll(/\brequire\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1]!);
    for (const s of specs) {
      if (s.startsWith(".")) queue.push(resolve(dirname(file), s.replace(/\.js$/, ".ts")));
      else others.add(s);
    }
  }
  return { files, others };
}

describe("what the server can reach", () => {
  const { files, others } = importGraph(join(here, "mcp.ts"));
  it("loads only this package's own source and a short list of safe modules", () => {
    expect(files.length).toBeGreaterThan(8);
    expect([...others].sort()).toEqual([...new Set([...others].filter((o) => ALLOWED.has(o)))].sort());
  });
  it("imports no network or database module and calls no fetch", () => {
    const FORBIDDEN = /["'](?:node:)?(?:http|https|http2|net|tls|dgram|dns|child_process|worker_threads|cluster)["']|@supabase|["']pg["']|postgres|@ziffr\/core|\bfetch\s*\(|XMLHttpRequest|WebSocket/;
    for (const f of files) expect(readFileSync(f, "utf8"), f).not.toMatch(FORBIDDEN);
    for (const o of others) expect(o).not.toMatch(/^(?:node:)?(?:http|https|http2|net|tls|dgram|dns|child_process)$|supabase|^pg$|@ziffr\/core/);
  });
});

/** The modules outside this package that the server's own files import: the MCP SDK's server side and zod. */
const ALLOWED = new Set(["@modelcontextprotocol/sdk/server/mcp.js", "@modelcontextprotocol/sdk/server/stdio.js", "zod"]);
