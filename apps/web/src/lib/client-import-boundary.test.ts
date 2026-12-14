// Server files may only import components and hooks' names from "use client" files (GLOSSARY: none; a build guard).
// Next replaces every export of a "use client" file with a stub for server code, so calling a plain function from one
// fails at request time ("Attempted to call x() from the server but x is on the client"), as limitWords did on the
// Installation Admin's Workspace page. Plain functions and constants belong in a module without "use client".
import { readdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = resolve(__dirname, "..");

/** Files with no directive that are only ever imported by client files, so the call runs in the browser. */
const CLIENT_ONLY_HELPERS = new Set(["lib/place-consenting.ts"]);

/** Every non-test source file under a folder. */
function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) sources(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.|\.d\.ts$/.test(name)) out.push(p);
  }
  return out;
}

/** Whether the file's first statement is the "use client" directive. */
const isClient = (text: string) => /^(\s*(\/\/[^\n]*\n|\/\*[\s\S]*?\*\/))*\s*["']use client["']/.test(text);

/** The file an import path points to, when it is one of ours. */
function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? join(SRC, spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(from), spec) : null;
  if (!base) return null;
  for (const c of [base + ".tsx", base + ".ts", join(base, "index.tsx"), join(base, "index.ts")]) if (existsSync(c)) return c;
  return null;
}

describe("server files and client files", () => {
  it("never call a plain function or constant exported from a 'use client' file", () => {
    const files = sources(SRC);
    const text = new Map(files.map((f) => [f, readFileSync(f, "utf8")]));
    const bad: string[] = [];
    for (const [file, src] of text) {
      if (isClient(src) || CLIENT_ONLY_HELPERS.has(file.slice(SRC.length + 1))) continue;
      for (const m of src.matchAll(/import\s+(?!type\b)([^;]*?)\s+from\s+["']([^"']+)["']/g)) {
        const target = resolveImport(file, m[2]);
        if (!target || !isClient(text.get(target) ?? "")) continue;
        const named = /\{([^}]*)\}/.exec(m[1])?.[1] ?? "";
        for (const part of named.split(",")) {
          const spec = part.trim();
          if (!spec || spec.startsWith("type ")) continue;
          const name = spec.split(/\s+as\s+/)[0].trim();
          // Components start with a capital letter; hooks only run in client files anyway.
          if (!/^[A-Z]/.test(name)) bad.push(`${file.slice(SRC.length + 1)} imports ${name} from ${m[2]}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
