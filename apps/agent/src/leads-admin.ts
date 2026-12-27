// Leads of the Sales Agent (spec 0099): the export and the right to be forgotten, as plain functions the two scripts call.
import type { DatabaseSync } from "node:sqlite";

const COLUMNS = ["id", "ts", "purpose", "email", "email_kind", "mx_checked", "consent_id", "consent_text", "consent_ts", "language", "name", "company", "people", "plan", "note"] as const;

/** One CSV field: quoted when needed, and a leading = + - @ is defused so a spreadsheet never runs it as a formula. */
export function csvField(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The leads as CSV. Default: only consented stay_in_touch rows (the ones a person may write to); `all` adds the follow-up rows. */
export function exportLeadsCsv(db: DatabaseSync, opts: { all?: boolean } = {}): string {
  const where = opts.all ? "" : "WHERE purpose = 'stay_in_touch' AND consent_id IS NOT NULL";
  const rows = db.prepare(`SELECT ${COLUMNS.join(", ")} FROM leads ${where} ORDER BY id`).all() as Array<Record<string, unknown>>;
  return [COLUMNS.join(","), ...rows.map((r) => COLUMNS.map((c) => csvField(r[c])).join(","))].join("\n") + "\n";
}

/** Deletes every lead row of an address (any case) and returns how many there were. */
export function forgetEmail(db: DatabaseSync, email: string): number {
  const r = db.prepare("DELETE FROM leads WHERE lower(email) = lower(?)").run(email.trim());
  return Number(r.changes);
}
