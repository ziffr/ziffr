// Whether the built web app is older than the code it is built from (GLOSSARY: Showcase). The gate (`showcase gate`) shows a
// Showcase in a real browser against the app built in apps/web/.next; that build only knows the code of the day it was made. The
// app is made of apps/web, packages/core and packages/showcase, so a change in any of them makes the build stale, and a
// check against a stale build proves nothing about the code you have now.
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/** The source folders the web app is built from, relative to the repository root. */
export const APP_SOURCE_DIRS = ["apps/web/src", "packages/core/src", "packages/showcase/src"] as const;

/** The file Next.js writes when a build finishes; its time is the time of the build. */
export const BUILD_MARKER = "apps/web/.next/BUILD_ID";

/** Whether the build can be used, and in plain words why not. */
export type BuildState = { stale: boolean; missing: boolean; reason: string };

/** The decision itself: a missing build or a source file newer than the build is stale. Times are in milliseconds. */
export function decideBuild(builtAtMs: number | null, newest: { path: string; ms: number } | null): BuildState {
  if (builtAtMs === null) return { stale: true, missing: true, reason: "the app is not built yet" };
  if (newest && newest.ms > builtAtMs) return { stale: true, missing: false, reason: `${newest.path} changed after the build` };
  return { stale: false, missing: false, reason: "the build is newer than its sources" };
}

/** Folders and files that are not part of what the app is built from. */
const SKIP = /(^|\/)(node_modules|\.next|dist)(\/|$)|\.test\.[cm]?[jt]sx?$|\.md$/;

/** The newest source file under the folders, by modification time; stops looking after `limit` files so a huge tree cannot hang it. */
export function newestSource(root: string, dirs: readonly string[] = APP_SOURCE_DIRS, limit = 50000): { path: string; ms: number } | null {
  let best: { path: string; ms: number } | null = null;
  let seen = 0;
  const walk = (rel: string): void => {
    let names: string[];
    try { names = readdirSync(join(root, rel)); } catch { return; }
    for (const name of names) {
      if (seen >= limit) return;
      const path = `${rel}/${name}`;
      if (SKIP.test(path)) continue;
      let st;
      try { st = statSync(join(root, path)); } catch { continue; }
      if (st.isDirectory()) { walk(path); continue; }
      seen += 1;
      if (!best || st.mtimeMs > best.ms) best = { path, ms: st.mtimeMs };
    }
  };
  for (const d of dirs) walk(d);
  return best;
}

/** The state of the build in a checkout. */
export function buildState(root: string): BuildState {
  const marker = join(root, BUILD_MARKER);
  return decideBuild(existsSync(marker) ? statSync(marker).mtimeMs : null, newestSource(root));
}
