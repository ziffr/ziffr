// The phone timing budget (scripts/phone-timing.mjs): the pure parts, not the browser run.
import assert from "node:assert/strict";
import { test } from "node:test";
import { giveLink, judge, median, parseArgs, safeUrl } from "./phone-timing.mjs";

test("median ignores missing numbers", () => {
  assert.equal(median([300, null, 100, 200]), 200);
  assert.equal(median([null]), null);
});

test("a job is over budget when first paint or finish is too slow, or unmeasured", () => {
  const budget = { first: 300, done: 1000 };
  assert.equal(judge("glance", { first: 90, done: 900 }, budget).ok, true);
  assert.deepEqual(judge("metric", { first: 328, done: 397 }, budget).reasons, ["first paint 328 ms is over 300 ms"]);
  assert.equal(judge("give", { first: 50, done: 1200 }, budget).ok, false);
  assert.equal(judge("thread", { first: null, done: null }, budget).ok, false);
});

test("options are checked and addresses stay on the origin", () => {
  assert.deepEqual(parseArgs(["--runs", "3"]), { runs: "3" });
  assert.throws(() => parseArgs(["--rusn", "3"]));
  assert.equal(safeUrl("http://localhost:3000", "/metrics/x"), "http://localhost:3000/metrics/x");
  assert.throws(() => safeUrl("http://localhost:3000", "https://evil.example/"));
  assert.throws(() => safeUrl("http://app.example", "/"));
});

test("the give page is a Schedule form first, then a personal form link", () => {
  assert.equal(giveLink(["/metrics/x", "/submit/abc", "/schedule/submit/visits?period=2026-10-01"]), "/schedule/submit/visits?period=2026-10-01");
  assert.equal(giveLink(["/submit/abc"]), "/submit/abc");
  assert.equal(giveLink(["/metrics/x"]), null);
});
