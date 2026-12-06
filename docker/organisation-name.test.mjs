// Tests for the implicit Organisation's name (#2119). Run with `node --test docker/organisation-name.test.mjs`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanOrganisationName, organisationNameForStart, organisationAction, FALLBACK_NAME } from "./organisation-name.mjs";

test("a name is trimmed and kept", () => {
  assert.deepEqual(cleanOrganisationName("  Acme GmbH  "), { ok: true, name: "Acme GmbH" });
});

test("empty, too long and control characters are refused with a plain message", () => {
  assert.equal(cleanOrganisationName("   ").ok, false);
  assert.equal(cleanOrganisationName("a".repeat(81)).ok, false);
  assert.equal(cleanOrganisationName("a".repeat(80)).ok, true);
  assert.equal(cleanOrganisationName("😀".repeat(80)).ok, true, "counted in characters, not bytes");
  for (const bad of ["Ac\tme", "Ac\nme", "Ac\u001bme", "Ac\u0000me", "Ac me"]) {
    const r = cleanOrganisationName(bad);
    assert.equal(r.ok, false);
    assert.match(r.reason, /control characters/);
  }
  assert.equal(cleanOrganisationName(undefined).ok, false);
});

test("a given name wins; the fallback only on a fresh Installation; never Installation", () => {
  assert.deepEqual(organisationNameForStart({ given: " Acme ", fresh: false }), { ok: true, name: "Acme" });
  assert.deepEqual(organisationNameForStart({ given: "", fresh: true }), { ok: true, name: FALLBACK_NAME });
  assert.deepEqual(organisationNameForStart({ given: undefined, fresh: true }), { ok: true, name: "My organisation" });
  assert.deepEqual(organisationNameForStart({ given: undefined, fresh: false }), { ok: true, name: "" });
  assert.equal(organisationNameForStart({ given: "a\tb", fresh: true }).ok, false);
});

test("only an Organisation still called Installation is renamed, so the rename is idempotent and keeps later renames", () => {
  assert.deepEqual(organisationAction([{ id: "o1", name: "Installation" }], "Acme"), { kind: "rename", id: "o1" });
  assert.deepEqual(organisationAction([{ id: "o1", name: "Acme" }], "Acme"), { kind: "none" });
  assert.deepEqual(organisationAction([{ id: "o1", name: "Later name" }], "Acme"), { kind: "none" });
  assert.deepEqual(organisationAction([{ id: "o1", name: "Installation" }], ""), { kind: "none" });
  assert.deepEqual(organisationAction([], "Acme"), { kind: "insert" });
  assert.deepEqual(organisationAction([], ""), { kind: "none" });
});
