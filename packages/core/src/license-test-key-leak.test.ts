// The test signing key's private half is public, so it is a forgery key if it ever ships (spec 0087 D8, ticket 3). Fails when any
// shipped source or built output holds its public or private half, in any spelling.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TEST_PUBLIC_KEY } from "./test-support/license-test-key";
import { findRepoRoot } from "./internal/repo-root.test-helper";

const root = findRepoRoot(__dirname);
const seed = readFileSync(join(__dirname, "test-support", "license-test-key.ts"), "utf8").match(/TEST_SEED = "([^"]+)"/)![1];
const raw = Buffer.from(TEST_PUBLIC_KEY, "base64url");
const needles = [TEST_PUBLIC_KEY, raw.toString("base64"), raw.toString("hex"), seed, Buffer.from(seed, "base64url").toString("base64")];

function files(dirs: string[], built: boolean): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      if (n === "node_modules" || n === "test-support" || n.startsWith(".") && n !== ".next") continue;
      const p = join(d, n);
      const s = statSync(p);
      if (s.isDirectory()) walk(p);
      else if (s.size < 5_000_000 && (built ? /\.(js|mjs|cjs|map|json|html)$/.test(n) : /\.(ts|tsx|mjs|js|json|sql|yml|yaml)$/.test(n) && !/\.test\.(ts|tsx|mjs)$/.test(n))) out.push(p);
    }
  };
  for (const d of dirs) { try { walk(join(root, d)); } catch { /* no such folder */ } }
  return out;
}

describe("the test License key never ships", () => {
  it("is in no shipped source", () => {
    for (const f of files(["packages", "apps", "ee", "supabase", "extensions", "docker"], false)) {
      const text = readFileSync(f, "utf8");
      for (const n of needles) expect(text.includes(n), `${f} holds the test License key`).toBe(false);
    }
  });
  it("is in no built output that exists here", () => {
    for (const f of files(["apps/web/.next", "apps/web/dist", "packages/core/dist", "apps/docs/dist"], true)) {
      const text = readFileSync(f, "utf8");
      for (const n of needles) expect(text.includes(n), `${f} holds the test License key`).toBe(false);
    }
  });
  it("is not in the production key list", async () => {
    const { LICENSE_KEYS } = await import("./license-keys");
    expect(LICENSE_KEYS.some((k) => k.publicKey === TEST_PUBLIC_KEY)).toBe(false);
  });
});
