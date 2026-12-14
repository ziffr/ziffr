// The words of the Metric File screen (spec 0115; GLOSSARY: Metric File): what each column means, the count line, and the
// name of each state, kept apart from the screen so they can be tested without a browser. Pure.
import type { MetricFilePreview, MetricFilePreviewState, MetricFileRunResult, MetricFileRunState } from "@ziffr/core/metrics-from-file-run";

export type Preview = MetricFilePreview;
export type Result = MetricFileRunResult;

/** One plain sentence per column of the file, in the file's own order; ticket #3042 refines the wording. */
export const COLUMN_WORDS: readonly (readonly [string, string])[] = [
  ["Name", "The Metric's name, up to 120 characters. Required."],
  ["Description", "What it is and why it matters. Optional."],
  ["Owner email", "The email of the Member who owns it. If it is empty or matches nobody here, you own it and it is listed afterwards."],
  ["How often", "Daily, Weekly, Monthly, Quarterly or Yearly. Empty means Monthly."],
  ["Number style", "Number, Currency or Percent. Empty means Number."],
  ["Unit", "The word or sign shown with the number, such as deals or EUR."],
  ["Unit position", "Before or After the number. Empty means After."],
  ["Decimals", "How many decimals to show, 0 to 4. Empty means 0."],
  ["Which way is good", "Higher is better, Lower is better, or Closer to target is better."],
  ["Target from", "The lowest number that counts as on target. Optional."],
  ["Target to", "The highest number that counts as on target. Optional."],
  ["Periods add up as", "Sum, Average, Last value or Does not combine."],
  ["If a period gets several values", "First, Last, Sum or Last (keep all). Empty means Last."],
  ["Who submits", "Emails of Members or Contacts, separated by a semicolon. Empty means you."],
  ["Ways to send values", "Web form, Email, Slack, Teams, Telegram, WhatsApp or API, separated by a semicolon. Empty means every way offered here."],
  ["Ask for a note", "Always, Only when off target or unusual, or Never."],
  ["How progress is judged", "By ratio, By distance, or Workspace default."],
  ["How it is calculated", "A short note on how the number is worked out. Optional."],
  ["Other names", "Other names people use for it, separated by a semicolon. Optional."],
];

const PREVIEW: Record<MetricFilePreviewState, { label: string; tone: "default" | "secondary" | "destructive" | "outline" }> = {
  will_make: { label: "Will be made", tone: "secondary" },
  needs_owner: { label: "Needs an owner", tone: "outline" },
  problem: { label: "Problem", tone: "destructive" },
  exists: { label: "Already exists", tone: "outline" },
  same_name: { label: "Same name as an earlier row", tone: "outline" },
};

/** The badge of a preview row; a row that would be made but lies beyond the Plan's room waits. */
export function previewStateWords(state: MetricFilePreviewState, waits: boolean) {
  return waits ? { label: "Waits: no room", tone: "outline" as const } : PREVIEW[state];
}

const RESULT: Record<MetricFileRunState, { label: string; tone: "default" | "secondary" | "destructive" | "outline" }> = {
  made: { label: "Made", tone: "secondary" },
  made_needs_owner: { label: "Made, needs an owner", tone: "outline" },
  skipped_exists: { label: "Skipped: already exists", tone: "outline" },
  skipped_same_name: { label: "Skipped: same name", tone: "outline" },
  not_made: { label: "Not made", tone: "destructive" },
  limit_reached: { label: "Not made: limit reached", tone: "destructive" },
};

/** The badge of a result row. */
export function resultStateWords(state: MetricFileRunState) {
  return RESULT[state];
}

/** How many Metrics the button would make: the rows that can be made and lie within the Plan's room. */
export function willBeMade(p: Extract<MetricFilePreview, { ok: true }>): number {
  return p.rows.filter((r) => (r.state === "will_make" || r.state === "needs_owner") && !r.waits).length;
}

/** The one line above the list: "12 will be made, 3 of them need an owner, 2 have a problem, 1 already exists." */
export function countLine(p: Extract<MetricFilePreview, { ok: true }>): string {
  const c = p.counts;
  const parts = [`${c.willMake + c.needOwner} will be made`];
  if (c.needOwner) parts[0] += `, ${c.needOwner} of them need${c.needOwner === 1 ? "s" : ""} an owner`;
  if (c.problem) parts.push(`${c.problem} ${c.problem === 1 ? "has" : "have"} a problem`);
  if (c.exists) parts.push(`${c.exists} already exist${c.exists === 1 ? "s" : ""}`);
  if (c.sameName) parts.push(`${c.sameName} repeat${c.sameName === 1 ? "s" : ""} a name in the file`);
  return `${parts.join(", ")}.`;
}

/** Said before the button when the Plan would stop the run part-way. */
export function roomLine(p: Extract<MetricFilePreview, { ok: true }>, makes: number): string | null {
  const wanted = p.counts.willMake + p.counts.needOwner;
  if (p.room === null || wanted <= p.room) return null;
  return `This Workspace may hold ${p.room} more Metric${p.room === 1 ? "" : "s"}. The first ${makes} row${makes === 1 ? "" : "s"} that can be made will be made; the rest wait.`;
}
