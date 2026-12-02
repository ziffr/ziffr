// The check that every ZIFFR_ variable read in code is documented or allowlisted (scripts/check-env-docs.mjs).
import assert from "node:assert/strict";
import { test } from "node:test";
import { missingNames, namesIn } from "./check-env-docs.mjs";

test("names are collected, prefix fragments that end in an underscore are not", () => {
  assert.deepEqual(namesIn("a ZIFFR_ONE and `ZIFFR_LIMIT_${x}` and ZIFFR_TWO2"), ["ZIFFR_ONE", "ZIFFR_TWO2"]);
});

test("a name in a doc or the allowlist is fine, any other is reported", () => {
  const code = ["ZIFFR_A", "ZIFFR_B", "ZIFFR_C"];
  assert.deepEqual(missingNames(code, "the `ZIFFR_A` setting", { ZIFFR_B: "dev only" }), ["ZIFFR_C"]);
});

test("a doc that names a longer variable does not document its prefix", () => {
  assert.deepEqual(missingNames(["ZIFFR_CLOUD"], "ZIFFR_CLOUD_KEY", {}), ["ZIFFR_CLOUD"]);
});

test("a documented pattern covers the names built from it", () => {
  const doc = "ZIFFR_TRIAL_LIMIT_<NAME>_DEFAULT";
  assert.deepEqual(missingNames(["ZIFFR_TRIAL_LIMIT_FEEDS_DEFAULT", "ZIFFR_TRIAL_LIMIT_FEEDS"], doc, {}), ["ZIFFR_TRIAL_LIMIT_FEEDS"]);
});
