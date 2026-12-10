// The gate's stale-build decision (GLOSSARY: Showcase).
import { mkdirSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildState, decideBuild, newestSource } from "./build-state.js";

describe("decideBuild", () => {
  it("calls a missing build stale", () => {
    expect(decideBuild(null, { path: "a", ms: 1 })).toMatchObject({ stale: true, missing: true });
  });
  it("calls a build older than a source stale and names the file", () => {
    const s = decideBuild(100, { path: "packages/core/src/x.ts", ms: 101 });
    expect(s.stale).toBe(true);
    expect(s.reason).toContain("packages/core/src/x.ts");
  });
  it("calls a build newer than every source fresh", () => {
    expect(decideBuild(100, { path: "a", ms: 100 }).stale).toBe(false);
    expect(decideBuild(100, null).stale).toBe(false);
  });
});

describe("buildState on a folder", () => {
  const touch = (root: string, rel: string, sec: number) => {
    mkdirSync(join(root, rel, ".."), { recursive: true });
    writeFileSync(join(root, rel), "x");
    utimesSync(join(root, rel), sec, sec);
  };
  it("sees a change in the core as well as in the web app, and ignores tests and the build output", () => {
    const root = mkdtempSync(join(tmpdir(), "build-state-"));
    touch(root, "apps/web/src/a.ts", 1000);
    touch(root, "packages/core/src/b.ts", 1000);
    touch(root, "apps/web/.next/BUILD_ID", 2000);
    expect(buildState(root).stale).toBe(false);
    touch(root, "packages/core/src/b.test.ts", 3000);
    touch(root, "packages/core/src/node_modules/c.ts", 3000);
    expect(buildState(root).stale).toBe(false);
    touch(root, "packages/core/src/b.ts", 3000);
    const s = buildState(root);
    expect(s.stale).toBe(true);
    expect(s.reason).toContain("packages/core/src/b.ts");
    expect(newestSource(root)?.path).toBe("packages/core/src/b.ts");
  });
  it("is missing without BUILD_ID", () => {
    const root = mkdtempSync(join(tmpdir(), "build-state-"));
    touch(root, "apps/web/src/a.ts", 1000);
    expect(buildState(root)).toMatchObject({ stale: true, missing: true });
  });
});
