import assert from "node:assert/strict";
import { test } from "node:test";
import { countCheckouts } from "./ci-checkouts.mjs";

const step = (name, conclusion = "success") => ({ name, conclusion });

test("counts successful checkout steps, not their clean-up, and a repeated job once", () => {
  const job = { run_id: 1, name: "a", started_at: "t", steps: [step("Run actions/checkout@v4"), step("Post Run actions/checkout@v4"), step("Run tests")] };
  const failed = { run_id: 1, name: "b", started_at: "t", steps: [step("Run actions/checkout@v4", "failure")] };
  assert.equal(countCheckouts([job, { ...job }, failed]), 1);
});
