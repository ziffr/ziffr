// The value file of a Hierarchy (GLOSSARY: Hierarchy cell, Submitter; spec 0131): a CSV with a row per item and number,
// previewed and then recorded. A row only finds its cell here; what happens to the value is decided by the paste rules of
// the core (only cells the person submits values for, Locked periods, Approval, limits), so a file opens nothing a paste
// does not. Items and numbers are named, and an item the person may not see is answered like one that does not exist.
// Ziffr Business License, see ../../LICENSE.
import { visibleMetricIds } from "@ziffr/core/access";
import { Refused, type Actor } from "@ziffr/core/actor";
import { textCell } from "@ziffr/core/csv-cells";
import { db } from "@ziffr/core/db";
import { refuseInDemo } from "@ziffr/core/demo";
import { yearStartOf } from "@ziffr/core/fiscal-year";
import { otherNameKey } from "@ziffr/core/other-names";
import { PASTE_LIMITS, readPeriodCell, splitDelimited } from "@ziffr/core/paste-reader";
import { NOT_NAMED, previewValues, recordPastedValues, type PasteOutcome, type PasteRow } from "@ziffr/core/paste-values";
import { periodStart, shiftPeriod, type Span } from "@ziffr/core/periods";
import { openRows } from "@ziffr/core/sealed-columns";
import { workspaceToday } from "@ziffr/core/workspace-clock";
import { answerReadingOf } from "@ziffr/core/workspace-settings";
import { cellsOfItems, namesOf, placesOf, who } from "./table";

/** The columns of a value file, in the words the template and the page use. */
export const VALUE_FILE_COLUMNS = ["Item", "Number", "Period", "Value"] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HIERARCHY_NOT_FOUND = "That Hierarchy was not found.";

/** One row of the file with what it does: `line` as a spreadsheet counts it, and either the outcome of the value or why
 * it is refused. The period and value are written as Ziffr writes them, or in the file's own words where the row could
 * not be read. */
export type ValueFileRow = {
  line: number;
  item: string;
  number: string;
  period: string;
  value: string;
  outcome: PasteOutcome;
  detail: string;
  /** Asks for Approval. */
  approval: boolean;
};
/** A value file previewed or recorded. `expected` goes back with the recording, so a change in between is said. */
export type ValueFileReport = { rows: ValueFileRow[]; empty: number; expected: Record<string, string> };

type NumberRow = { id: string; name: string; period: Span };

/** What both the file and the template start from: the items the person may name and the Hierarchy's numbers. */
async function read(actor: Actor, hierarchyId: string) {
  refuseInDemo(actor);
  const me = await who(actor);
  if (!UUID.test(hierarchyId)) throw new Refused(HIERARCHY_NOT_FOUND);
  const { data: found } = await db().from("hierarchies").select("id").eq("workspace_id", me.ws).eq("id", hierarchyId).maybeSingle().throwOnError();
  if (!found) throw new Refused(HIERARCHY_NOT_FOUND);
  const [places, { data: numberRows }, today] = await Promise.all([
    placesOf(me.ws, hierarchyId),
    db().from("hierarchy_numbers").select("id, name, period").eq("workspace_id", me.ws).eq("hierarchy_id", hierarchyId).is("removed_at", null).order("created_at").order("id").throwOnError(),
    workspaceToday(me.ws),
  ]);
  const itemIds = [...new Set(places.map((p) => p.item_id))];
  const cells = await cellsOfItems(me.ws, itemIds);
  const visible = await visibleMetricIds(me.ws, me.person, cells);
  const sees = new Set(cells.filter((c) => visible.has(c.id)).map((c) => c.hierarchy_item_id));
  if (!me.admin && !sees.size) throw new Refused(HIERARCHY_NOT_FOUND);
  const mayName = itemIds.filter((id) => me.admin || sees.has(id));
  const [names, numbers] = await Promise.all([
    namesOf(me.ws, mayName),
    openRows("hierarchy_numbers", me.ws, (numberRows ?? []) as NumberRow[]) as Promise<NumberRow[]>,
  ]);
  const month = `${today.slice(0, 7)}-01`;
  const current = new Set(places.filter((p) => p.from_month <= month && (p.last_month === null || p.last_month >= month)).map((p) => p.item_id));
  return { me, names, numbers, cells: cells.filter((c) => visible.has(c.id)), current, today };
}

/** Where a cell of a file sits: untrusted text, refused when it could break a row apart. */
const BREAKS = /[\t\r\n"]/;

/** The rows of the file, each with the slug of its cell or why it has none. */
async function resolve(actor: Actor, input: unknown) {
  refuseInDemo(actor);
  const i = (input ?? {}) as { hierarchyId?: unknown; file?: unknown };
  if (typeof i.hierarchyId !== "string" || typeof i.file !== "string") throw new Refused("Choose a CSV file.");
  if (new TextEncoder().encode(i.file).length > PASTE_LIMITS.bytes) throw new Refused("That file is larger than 256 KB.");
  if (i.file.includes("�") || i.file.includes("\u0000")) throw new Refused("Ziffr could not read that file. Save the file as CSV UTF-8.");
  const text = i.file.replace(/^﻿/, "");
  const first = text.split(/\r?\n/, 1)[0];
  const delimiter = first.includes("\t") ? "\t" : first.includes(";") ? ";" : ",";
  const all = splitDelimited(text, delimiter).map((cells, n) => ({ cells, line: n + 1 })).filter((r) => r.cells.some((c) => c.trim() !== ""));
  const [header, ...body] = all;
  const key = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
  const at = VALUE_FILE_COLUMNS.map((c) => header?.cells.findIndex((h) => key(h) === key(c)) ?? -1);
  if (at.some((x) => x < 0)) throw new Refused("The first row needs the columns Item, Number, Period and Value.");
  if (body.length > PASTE_LIMITS.values) throw new Refused(`A file holds at most ${PASTE_LIMITS.values} rows.`);

  const { me, names, numbers, cells, current, today } = await read(actor, i.hierarchyId);
  const [yearStart, reading] = await Promise.all([yearStartOf(me.ws), answerReadingOf(me.ws)]);
  const itemsByName = new Map<string, string[]>();
  for (const [id, name] of names) itemsByName.set(otherNameKey(name), [...(itemsByName.get(otherNameKey(name)) ?? []), id]);
  // Only numbers the person sees a cell of: a guessed name of a hidden one is answered like one that does not exist.
  const numberByName = new Map(numbers.filter((n) => me.admin || cells.some((c) => c.hierarchy_number_id === n.id)).map((n) => [otherNameKey(n.name), n]));
  const cellOf = new Map(cells.map((c) => [`${c.hierarchy_item_id} ${c.hierarchy_number_id}`, c]));

  const refused: ValueFileRow[] = [];
  const found: { row: ValueFileRow; slug: string }[] = [];
  let empty = 0;
  for (const r of body) {
    // A name the template guarded against spreadsheet formulas carries an apostrophe in front.
    const [item, number, period, value] = at.map((x) => (r.cells[x] ?? "").trim().replace(/^'(?=[=+\-@＝＋－＠])/, ""));
    if (!value) {
      empty++;
      continue;
    }
    const row: ValueFileRow = { line: r.line, item, number, period, value, outcome: "refused", detail: "", approval: false };
    const no = (detail: string) => void refused.push({ ...row, detail });
    const ids = itemsByName.get(otherNameKey(item)) ?? [];
    const id = ids.length > 1 ? ids.filter((x) => current.has(x)) : ids;
    const n = numberByName.get(otherNameKey(number));
    if (!id.length) no(`There is no item called "${item}" in this Hierarchy, or you may not see it.`);
    else if (id.length > 1) no(`More than one item is called "${item}".`);
    else if (!n) no(`"${number}" is not a number of this Hierarchy, or you may not see it.`);
    else if (!cellOf.has(`${id[0]} ${n.id}`)) no(`${item} takes no ${n.name}, or you may not see it.`);
    else if ([period, value].some((c) => BREAKS.test(c))) no("A cell of this row holds a quote or a line break.");
    else if (!readPeriodCell(period, { today, yearStart, ...reading })) no(`"${period}" is not a period. Write it like 2026-03, Q1 2026 or 2026-03-02.`);
    else found.push({ row, slug: cellOf.get(`${id[0]} ${n.id}`)!.slug });
  }
  return { refused, found, empty, text: found.map((f) => `${f.slug}\t${f.row.period}\t${f.row.value}`).join("\n") };
}

/** The line of the file a row of the paste came from: the paste has one row per found row, in the same order. */
const rowAt = (found: { row: ValueFileRow }[], place: string) => found[Number(place.replace(/^[A-Z]+/, "")) - 1];

/** A refusal for not being named, saying where to be named for many items at once. */
const whereToBeNamed = (actor: Actor, detail: string) => {
  if (!detail.startsWith(NOT_NAMED)) return detail;
  const hint = actor.role === "owner" || actor.role === "admin"
    ? "To add yourself on many items at once, use Who submits on the Hierarchy's own page."
    : "An Owner or Admin can add you on many items at once on the Hierarchy's page.";
  return `${detail} ${hint}`;
};

function report(actor: Actor, resolved: Awaited<ReturnType<typeof resolve>>, pasted: PasteRow[]): ValueFileReport {
  const done = pasted.map((p): ValueFileRow => ({ ...rowAt(resolved.found, p.place).row, period: p.periodLabel ?? rowAt(resolved.found, p.place).row.period, value: p.valueText ?? rowAt(resolved.found, p.place).row.value, outcome: p.outcome, detail: whereToBeNamed(actor, p.detail), approval: p.approval !== null }));
  return {
    rows: [...resolved.refused, ...done].sort((a, b) => a.line - b.line),
    empty: resolved.empty,
    expected: Object.fromEntries(pasted.map((p) => [p.place, p.outcome])),
  };
}

/** What each row of the file would do, without recording anything. */
export async function previewValueFile(actor: Actor, input: { hierarchyId: string; file: string }): Promise<ValueFileReport> {
  const r = await resolve(actor, input);
  if (!r.found.length) return report(actor, r, []);
  const p = await previewValues(actor, { text: r.text, layout: "long" });
  if (!p.ok) throw new Refused(p.detail);
  return report(actor, r, p.rows);
}

/** Records the file's rows that can be, each as a paste would, and says what became of every row. */
export async function recordValueFile(actor: Actor, input: { hierarchyId: string; file: string; expected?: Record<string, string> }): Promise<ValueFileReport> {
  const r = await resolve(actor, input);
  if (!r.found.length) return report(actor, r, []);
  const p = await recordPastedValues(actor, { text: r.text, layout: "long", expected: input.expected });
  if (!p.ok) throw new Refused(p.detail);
  return report(actor, r, p.rows);
}

/** A file to fill in: a row for each cell the person submits values for, with the period that last ended and no value. */
export async function valueFileTemplate(actor: Actor, hierarchyId: string): Promise<string> {
  const { me, names, numbers, cells, today } = await read(actor, hierarchyId);
  const [yearStart, { data: tokens }] = await Promise.all([
    yearStartOf(me.ws),
    db().from("tokens").select("metric_id").eq("workspace_id", me.ws).eq("submitter_id", me.person).throwOnError(),
  ]);
  const mine = new Set((tokens ?? []).map((t) => t.metric_id as number));
  const rows = cells.flatMap((c) => {
    const n = numbers.find((x) => x.id === c.hierarchy_number_id);
    if (!n || !mine.has(c.id) || c.archived_at) return [];
    const start = shiftPeriod(periodStart(today, n.period, yearStart), n.period, -1);
    const period = n.period === "month" ? start.slice(0, 7) : start;
    return [{ item: names.get(c.hierarchy_item_id) ?? "", number: n.name, period }];
  });
  rows.sort((a, b) => a.item.localeCompare(b.item) || a.number.localeCompare(b.number));
  return [VALUE_FILE_COLUMNS.join(","), ...rows.slice(0, PASTE_LIMITS.values).map((r) => `${textCell(r.item)},${textCell(r.number)},${r.period},`)].join("\r\n") + "\r\n";
}
