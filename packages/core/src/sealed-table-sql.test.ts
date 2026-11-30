// The sealed columns (GLOSSARY: Workspace Key; spec 0028) as the newest migration's `seal_table` names them, tried
// without a database: each migration that seals a column replaces the whole function, so one copied from an older
// definition silently drops columns from the re-encryption job.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ALL_SEALED_COLUMNS, SEALED_NUMBERS } from "./sealed-columns";

const MIGRATIONS = join(__dirname, "../../../supabase/migrations");

/** Table and column pairs, sorted. */
const pairs = (lists: Record<string, readonly string[]>) => Object.entries(lists).flatMap(([t, cols]) => cols.map((c) => `${t}.${c}`)).sort();

describe("seal_table in the newest migration", () => {
  const sql = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()
    .map((f) => readFileSync(join(MIGRATIONS, f), "utf8").match(/create (?:or replace )?function seal_table\([\s\S]*?\n\$\$;/g)?.at(-1))
    .filter(Boolean).at(-1)!;
  const named = (list: "cols" | "ncols") => Object.fromEntries([...sql.matchAll(/when '(\w+)' then ([\s\S]*?)(?=\n\s*(?:when '|else ))/g)]
    .map(([, table, body]) => [table, [...(body.match(new RegExp(`\\b${list} := array\\[([^\\]]*)\\]`))?.[1] ?? "").matchAll(/'(\w+)'/g)].map((m) => m[1])]));

  it("names the same columns as SEALED_COLUMNS and its neighbours", () => {
    expect(pairs(named("cols"))).toEqual(pairs(ALL_SEALED_COLUMNS));
    expect(pairs(named("ncols"))).toEqual(pairs(SEALED_NUMBERS));
  });
});
