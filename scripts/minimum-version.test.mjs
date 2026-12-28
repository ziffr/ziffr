// Run with `node --test scripts/minimum-version.test.mjs`. A migration that drops a table or a column also raises the
// Minimum Version first (GLOSSARY.md), or an older release would be started on a database it does not fit.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const folder = fileURLToPath(new URL("../supabase/migrations", import.meta.url));
// The migration that brought the Minimum Version; what came before it is in every release that reads it.
const SINCE = "20271240000012_minimum_app_version.sql";

/** The first removal of a table or column that no raise of the Minimum Version precedes, or null. */
function unraised(sql) {
  const text = sql.replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, " ").toLowerCase();
  const temporary = [...text.matchAll(/create\s+temp(?:orary)?\s+table\s+(?:if\s+not\s+exists\s+)?([\w."]+)/g)].map((m) => m[1]);
  const raise = text.search(/raise_minimum_app_version\s*\(\s*'\d+\.\d+\.\d+'/);
  const removals = [];
  for (const m of text.matchAll(/\bdrop\s+table\s+(?:if\s+exists\s+)?([\w."]+)/g)) {
    if (!temporary.includes(m[1])) removals.push(m.index);
  }
  for (const statement of text.matchAll(/\balter\s+table\s[^;]*/g)) {
    const at = statement[0].search(/\bdrop\s+(?!constraint\b|default\b|not\s+null\b|expression\b|identity\b)|\brename\s+(?!constraint\b)/);
    if (at >= 0) removals.push(statement.index + at);
  }
  const first = Math.min(...removals);
  if (!removals.length || (raise >= 0 && raise < first)) return null;
  return text.slice(first, first + 60).replace(/\s+/g, " ");
}

test("the check sees removals and accepts a raise before them", () => {
  for (const sql of ["drop table a;", "drop table if exists public.a cascade;", "alter table a drop column b;", "alter table a add c int, drop b;", "alter table a rename column b to c;", "alter table a rename to b;"]) {
    assert.ok(unraised(sql), sql);
    assert.equal(unraised(`select public.raise_minimum_app_version('1.2.3');\n${sql}`), null, sql);
    assert.ok(unraised(`${sql}\nselect public.raise_minimum_app_version('1.2.3');`), sql);
  }
  for (const sql of ["create temp table t (a int); drop table t;", "alter table a drop constraint b;", "alter table a alter column b drop not null;", "alter table a alter b drop default;", "-- drop table a;\nselect 1;"]) {
    assert.equal(unraised(sql), null, sql);
  }
});

test("no migration drops a table or column without raising the Minimum Version", () => {
  const files = readdirSync(folder).filter((name) => name.endsWith(".sql"));
  assert.ok(files.includes(SINCE));
  const bad = files.filter((name) => name > SINCE).flatMap((name) => {
    const found = unraised(readFileSync(join(folder, name), "utf8"));
    return found ? [`${name}: ${found} (add select public.raise_minimum_app_version('X.Y.Z'); before it)`] : [];
  });
  assert.deepEqual(bad, []);
});
