// The functions that delete a Workspace keep time limits of their own (issue #3551; GLOSSARY: Workspace). `create or
// replace function` drops it, so a later migration that replaces one must set it again; this reads the migrations in order.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const FOLDER = new URL("../../../supabase/migrations/", import.meta.url);
const DELETIONS = [
  "delete_trial_workspace", "delete_workspace_now", "delete_workspace_now_if_sole", "delete_requested_workspace", "delete_requested_workspace_outcome",
  "delete_unused_workspace", "delete_practice_workspace", "remove_untouched_practice_workspace", "delete_showcase_workspace", "delete_showcase_organisation", "undo_import_workspace",
];

describe("the functions that delete a Workspace", () => {
  it("have a time limit of their own after the last migration that touches them", () => {
    const sql = readdirSync(FOLDER).filter((f) => f.endsWith(".sql")).sort().map((f) => readFileSync(new URL(f, FOLDER), "utf8")).join("\n");
    const without = DELETIONS.filter((name) => {
      const made = [...sql.matchAll(new RegExp(`create (?:or replace )?function (?:public\\.)?${name}\\s*\\(`, "gi"))].at(-1)?.index;
      const limited = [...sql.matchAll(new RegExp(`alter function ${name}\\([^)]*\\) set statement_timeout = '4min' set lock_timeout = '5s'`, "gi"))].at(-1)?.index;
      return made === undefined || limited === undefined || limited < made;
    });
    expect(without).toEqual([]);
  });
});
