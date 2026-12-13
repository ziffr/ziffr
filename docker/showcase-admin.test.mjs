// Tests for the operator's Showcase command: what it asks the route for, and that a key's secret is printed once and only by `show`.
// Run with `node --test docker/showcase-admin.test.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseArgs, show, toRequest } from "./showcase-admin.mjs";

test("a Partner is made from a slug, a name and the Admin's address", () => {
  assert.deepEqual(toRequest(["partner", "create", "acme", "Acme", "Consulting", "--admin", "a@b.co", "--max", "5"]), { command: "partner.create", slug: "acme", name: "Acme Consulting", admin: "a@b.co", max: 5 });
  assert.throws(() => toRequest(["partner", "create", "acme"]), /Use:/);
  assert.throws(() => toRequest(["partner", "create", "acme", "A", "--max", "x"]), /whole number/);
});

test("keys are made, listed and revoked; scope words are the short ones", () => {
  const r = toRequest(["key", "make", "--partner", "acme", "--person", "a@b.co", "--name", "laptop", "--scopes", "read,build", "--days", "30"]);
  assert.deepEqual(r.scopes, ["showcase:read", "showcase:build"]);
  assert.equal(r.days, 30);
  assert.deepEqual(toRequest(["key", "revoke", "zsk_0123456789ab"]), { command: "key.revoke", prefix: "0123456789ab" });
  assert.deepEqual(toRequest(["key", "revoke", "0123456789ab"]).prefix, "0123456789ab");
  assert.throws(() => toRequest(["key", "revoke", "zsk_0123456789ab_secret"]), /prefix/);
  assert.deepEqual(toRequest(["partner", "record", "ziffr", "on"]), { command: "partner.record", slug: "ziffr", on: true });
  assert.throws(() => toRequest(["partner", "record", "ziffr", "yes"]), /on\|off/);
  assert.deepEqual(toRequest(["key", "list", "acme"]), { command: "key.list", partner: "acme" });
});

test("odd arguments are refused, not guessed", () => {
  assert.throws(() => parseArgs(["--name"]), /needs a value/);
  assert.throws(() => parseArgs(["--a", "1", "--a", "2"]), /twice/);
  assert.throws(() => toRequest(["partner", "list", "--x", "1"]), /Unknown option/);
  assert.throws(() => toRequest(["nothing"]), /Use:/);
});

test("the secret of a new key is on a line of its own, and the command writes no file", () => {
  const fake = ["zsk", "0123456789ab", "S"].join("_");
  const out = show({ key: { prefix: "0123456789ab", secret: fake, expiresAt: "2027-01-01T00:00:00Z" } }).split("\n");
  assert.equal(out[1], fake);
  const src = readFileSync(new URL("./showcase-admin.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src, /writeFile|appendFile|createWriteStream/);
  assert.equal([...src.matchAll(/\.secret/g)].length, 1); // only in `show`
});
