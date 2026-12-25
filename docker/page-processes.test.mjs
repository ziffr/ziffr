// Run with `node --test docker/page-processes.test.mjs`. Which requests the proxy may give to the processes that only draw
// pages (docker/README.md, "Many people at the same time"). Everything else must reach `app`, which alone holds the pace
// limits, the guard against a form sent twice and the running jobs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const compose = readFileSync(new URL("./compose.yml", import.meta.url), "utf8");
const matcher = /@drawn \{([\s\S]*?)\n\s*\}\n/.exec(compose)[1];
// Compose writes a dollar sign as two.
const drawn = new RegExp(/path_regexp (\S+)/.exec(matcher)[1].replaceAll("$$", "$"));
const kept = /not path (.+)/.exec(matcher)[1].trim().split(" ");
const shared = (path) => drawn.test(path) && !kept.includes(path);

test("only reading is shared", () => {
  assert.match(matcher, /^\s*method GET$/m);
});

test("the pages people open most are shared", () => {
  for (const path of ["/", "/metrics", "/metrics/revenue", "/dashboards", "/dashboards/12"]) assert.ok(shared(path), path);
});

test("everything else stays with the app", () => {
  for (const path of ["/metrics/new", "/metrics/new/from-file/template", "/metrics/offered/3", "/api/health", "/api/v1/metrics", "/mcp", "/settings", "/print-pass/1", "/auth/callback", "/login", "/decks/1", "/dashboards/1/file", "/installation", "/metricsx"]) assert.ok(!shared(path), path);
});

test("where a Metric is used stays with the app, whose memory holds its pace", () => {
  assert.ok(matcher.includes("not query tab=where-used"));
});

test("a process that only draws pages says so, and makes no setup code", () => {
  const pages = compose.slice(compose.indexOf("\n  pages:\n"));
  assert.ok(pages.slice(0, pages.indexOf("deploy:")).includes('ZIFFR_PAGES_ONLY: "1"'));
  assert.ok(readFileSync(new URL("../apps/web/src/instrumentation-node.ts", import.meta.url), "utf8").includes("ZIFFR_PAGES_ONLY) return;\n  try {\n    await prepareSetupCode"));
});

test("no shared address is a route handler, which may do more than draw", () => {
  const app = new URL("../apps/web/src/app/", import.meta.url);
  for (const folder of ["", "metrics/", "metrics/[slug]/", "dashboards/", "dashboards/[id]/"]) {
    assert.ok(existsSync(new URL(`${folder}page.tsx`, app)), folder);
    assert.ok(!existsSync(new URL(`${folder}route.ts`, app)), folder);
  }
});

test("there are none unless asked for, and the proxy then knows only the app", () => {
  assert.match(compose, /replicas: "\$\{ZIFFR_PAGE_PROCESSES:-0\}"/);
  assert.ok(compose.includes("reverse_proxy app:3000${ZIFFR_PAGE_PROCESSES:+ pages:3000} {"));
});
