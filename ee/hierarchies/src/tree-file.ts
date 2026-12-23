// Reading a tree file (GLOSSARY: Hierarchy; spec 0131): a CSV of item, parent and owner from which a Hierarchy is made.
// Pure, like the reader of a Metric File: text in, rows or a plain-word refusal out; the preview and the confirm both
// read the file's text on the server. A cell that starts like a formula is kept as text and never evaluated.
// Ziffr Business License, see ../../LICENSE.
import { otherNameKey } from "@ziffr/core/other-names";
import { PASTE_LIMITS, splitDelimited } from "@ziffr/core/paste-reader";
import { HIERARCHY_FULL, HIERARCHY_LIMITS, hierarchyName } from "./tree";

/** The columns of a tree file, in the words the template and the page use. */
export const TREE_FILE_COLUMNS = ["Item", "Parent", "Owner email"] as const;

/** The example file offered for download. */
export const TREE_FILE_TEMPLATE = `${TREE_FILE_COLUMNS.join(",")}\r\nGroup,,\r\nDACH,Group,\r\nNordics,Group,\r\nGermany,DACH,\r\nAustria,DACH,\r\n`;

/** One row of a tree file. */
export type TreeFileRow = { name: string; parent: string | null; ownerEmail: string | null };

const key = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

/** The rows of a tree file from untrusted input, or why none of it is taken. */
export function readTreeFile(input: unknown): { rows: TreeFileRow[] } | { error: string } {
  if (typeof input !== "string") return { error: "Choose a CSV file." };
  if (new TextEncoder().encode(input).length > PASTE_LIMITS.bytes) return { error: "That file is larger than 256 KB." };
  if (input.includes("�") || input.includes("\u0000")) return { error: "Ziffr could not read that file. Save the file as CSV UTF-8." };
  const text = input.replace(/^﻿/, "");
  const first = text.split(/\r?\n/, 1)[0];
  const delimiter = first.includes("\t") ? "\t" : first.includes(";") ? ";" : ",";
  const [header, ...body] = splitDelimited(text, delimiter).filter((r) => r.some((c) => c.trim() !== ""));
  if (!header) return { error: "That file is empty." };
  const at = TREE_FILE_COLUMNS.map((c) => header.findIndex((h) => key(h) === key(c)));
  if (at[0] < 0 || at[1] < 0) return { error: "The first row needs the columns Item and Parent." };
  if (!body.length) return { error: "That file has no items." };
  if (body.length > HIERARCHY_LIMITS.items) return { error: HIERARCHY_FULL.items };

  const rows: TreeFileRow[] = [];
  const seen = new Map<string, TreeFileRow>();
  for (const [n, cells] of body.entries()) {
    const cell = (i: number) => (at[i] < 0 ? "" : (cells[at[i]] ?? "").trim());
    if (!cell(0)) return { error: "Every row needs a name in the column Item." };
    const item = hierarchyName(cell(0), `the item in row ${n + 2}`);
    const above = cell(1) ? hierarchyName(cell(1), `the parent in row ${n + 2}`) : null;
    if ("error" in item) return item;
    if (above && "error" in above) return above;
    const { name } = item;
    const parent = above?.name ?? null;
    const before = seen.get(otherNameKey(name));
    if (before) {
      const two = otherNameKey(before.parent ?? "") !== otherNameKey(parent ?? "");
      return { error: two ? `${name} has two parents. An item has one.` : `${name} is in the file twice.` };
    }
    const row = { name, parent, ownerEmail: cell(2).toLowerCase() || null };
    seen.set(otherNameKey(name), row);
    rows.push(row);
  }
  for (const r of rows) {
    if (r.parent && !seen.has(otherNameKey(r.parent))) return { error: `${r.name} sits under ${r.parent}, which has no row of its own.` };
  }
  return { rows };
}
