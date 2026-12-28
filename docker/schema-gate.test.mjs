// Run with `node --test docker/schema-gate.test.mjs`. When an older release may start on a newer database.
import assert from "node:assert/strict";
import { test } from "node:test";
import { mayUseNewerDatabase, migrationVersions } from "./schema-gate.mjs";

const local = ["1", "2"];
const ask = (applied, minimum = "1.0.0", version = "1.2.0") => mayUseNewerDatabase({ state: { applied, minimum }, local, version });

test("a database with more migrations is used when the Minimum Version allows this release", () => {
  assert.equal(ask(["1", "2", "3"]), true);
  assert.equal(ask(["1", "2", "3"], "1.2.0"), true);
  assert.equal(ask(["1", "2", "3"], "0.9.9", "0.10.0"), true);
});

test("everything else is left to the push", () => {
  assert.equal(ask(["1", "2"]), false, "nothing extra");
  assert.equal(ask(["1", "3"]), false, "one of this release's is missing");
  assert.equal(ask(["1", "2", "3"], "1.3.0"), false, "too old for this database");
  assert.equal(ask(["1", "2", "3"], "1.0.0", "main-abc"), false, "not a release");
  assert.equal(ask(["1", "2", "3"], null), false);
  assert.equal(mayUseNewerDatabase({ state: null, local, version: "1.2.0" }), false, "a failed read");
  assert.equal(mayUseNewerDatabase({ state: { applied: ["1"], minimum: "0.0.0" }, local: [], version: "1.2.0" }), false);
});

test("migration versions come from the file names", () => {
  assert.deepEqual(migrationVersions(["20260101000000_a.sql", "README.md"]), ["20260101000000"]);
});
