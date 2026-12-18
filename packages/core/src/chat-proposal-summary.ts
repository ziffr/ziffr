// The summary of a Chat Proposal (spec 0123, ticket 4; GLOSSARY: Metric, Approval, Number Style). Pure: Ziffr writes
// every sentence from typed fields and the outcome of a dry run, never from words of the model. Names are Ziffr's own
// copy of a Metric's name and are escaped for the channel, cut and made hard to confuse; what the state before says
// comes only from what the asker may read.
import { formatValue, type ValueUnit } from "./format";
import type { NumberStyle } from "./number-style";

/** The languages the chat answers speak (as chat-answers.ts). */
export type SummaryLanguage = "en" | "de";
/** The channels that show a summary. */
export type SummaryChannel = "slack" | "telegram" | "teams" | "whatsapp";

const say = (language: SummaryLanguage, en: string, de: string) => (language === "de" ? de : en);

/** How long a name is shown, in characters, before the ellipsis. */
export const SHOWN_NAME_LENGTH = 60;

// Control characters, line breaks, zero-width and bidirectional marks: none may reach a channel inside a name.
const HIDDEN = new RegExp("[\\u200b-\\u200f\\u202a-\\u202e\\u2060-\\u2069\\ufeff]", "gu");
const CONTROL = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u2028\\u2029]", "gu");
const ZWSP = "​";

/** A name with hidden and bidirectional marks gone and every run of white space one space. */
export function collapseName(name: string): string {
  return String(name).normalize("NFKC").replace(HIDDEN, "").replace(CONTROL, " ").replace(/\s+/gu, " ").trim();
}

const cut = (s: string, n: number) => (Array.from(s).length > n ? `${Array.from(s).slice(0, n - 1).join("")}…` : s);

/** Text made safe to stand inside a message of the channel: Slack's & < >, Telegram's HTML set, Teams' markdown
 * characters, and WhatsApp's formatting marks; a link is broken so that no channel makes one of it. Input is cleaned
 * and cut first, so an entity is never split. */
export function escapeForChannel(text: string, channel: SummaryChannel, max = SHOWN_NAME_LENGTH): string {
  const s = cut(collapseName(text), max).replace(/:\/\//gu, `:/${ZWSP}/`);
  switch (channel) {
    case "slack":
      return s.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;").replace(/([*_~`])/gu, `$1${ZWSP}`);
    case "telegram":
      return s.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;").replace(/"/gu, "&quot;");
    case "teams":
      return s.replace(/([\\`*_~[\]()<>#|])/gu, "\\$1");
    case "whatsapp":
      return s.replace(/([*_~`])/gu, `$1${ZWSP}`);
  }
}

// A short stand-in for a key that is too long to show whole: its start and a checksum of all of it.
function keyLabel(key: string): string {
  const k = collapseName(key);
  if (Array.from(k).length <= 20) return k;
  let h = 0x811c9dc5;
  for (const c of k) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193) >>> 0;
  return `${Array.from(k).slice(0, 6).join("")}…${h.toString(16).padStart(8, "0")}`;
}

/** What the name of a Metric shows, within 60 characters. Where another Metric the person may write shares the shown
 * start (the names cut to the same text, compared without regard to case) the part that differs is shown; where only
 * case or spacing differs, the key is shown as well, so two near identical names cannot be mixed up in one tap. */
export function shownMetricName(name: string, key: string, writable: readonly { key: string; name: string }[]): string {
  const mine = collapseName(name);
  const shown = cut(mine, SHOWN_NAME_LENGTH);
  const clash = writable.filter((o) => o.key !== key && cut(collapseName(o.name), SHOWN_NAME_LENGTH).toLowerCase() === shown.toLowerCase());
  if (!clash.length) return shown;
  const mineChars = Array.from(mine);
  const low = Array.from(mine.toLowerCase());
  let diff = 0;
  let same = false;
  for (const o of clash) {
    const other = Array.from(collapseName(o.name).toLowerCase());
    let i = 0;
    while (i < low.length && i < other.length && low[i] === other[i]) i++;
    // The first place that tells this name from every clashing one is the latest of the first differences.
    diff = Math.max(diff, i);
    if (i >= low.length && i >= other.length) same = true;
  }
  // Names that differ only in case or spacing: the key tells them apart.
  if (same || diff >= mineChars.length) return `${cut(mine, 36)} (${keyLabel(key)})`;
  // Both names are longer than what is shown, so the difference lies past the start: show start and difference, and
  // the key as well, so the label of each is its own whatever the other names are.
  const from = Math.max(20, diff - 8);
  const more = from + 20 < mineChars.length ? "…" : "";
  return `${mineChars.slice(0, 12).join("")}… ${mineChars.slice(from, from + 20).join("")}${more} (${keyLabel(key)})`;
}

/** What the asker may know of the state before. `value` only when they may read it. */
export type BeforeState = { kind: "empty" } | { kind: "value"; value: number } | { kind: "exists" } | { kind: "unknown" };

/** What the dry run of the core said would happen. */
export type DryRunOutcome = "recorded" | "wait_for_approval" | "may_wait_for_approval" | "added_to_existing";

/** One value of a record proposal, as Ziffr holds it. */
export type RecordSummaryItem = {
  metricKey: string;
  metricName: string;
  /** The Period as Ziffr's own period code writes it ("August 2026"). */
  periodLabel: string;
  value: number;
  /** The person's own token when it differs from the value ("42k"). */
  token?: string;
  unit: ValueUnit;
  before: BeforeState;
  /** Whether the asker may read what stands there (their own value, not a total they may not see). */
  mayReadBefore: boolean;
  /** The Metric adds up what people send: a Submitter never sees the total. */
  addsUp: boolean;
  outcome: DryRunOutcome;
};

/** What a summary is made of. */
export type SummaryContext = {
  language: SummaryLanguage;
  channel: SummaryChannel;
  style: NumberStyle;
  /** The Metrics the person may write, for names that look alike. */
  writable: readonly { key: string; name: string }[];
  /** The Workspace's name, given where the person's chat account is in more than one. */
  workspaceName?: string;
};

/** The buttons of a summary: fixed words. */
export type SummaryWords = { yes: string; no: string };

/** A summary for the person: text and the words of its buttons. */
export type ProposalSummary = { text: string } & SummaryWords;

/** A value as the Workspace writes it, escaped for the channel: a Metric's unit is text somebody typed. */
const shownValue = (unit: ValueUnit, v: number, ctx: SummaryContext) => escapeForChannel(formatValue(unit, v, ctx.style), ctx.channel, 60);

const name = (ctx: SummaryContext, key: string, n: string) => escapeForChannel(shownMetricName(n, key, ctx.writable), ctx.channel, 80);

function beforeWords(i: RecordSummaryItem, ctx: SummaryContext): string {
  const l = ctx.language;
  // An add-up Metric never shows its total, whatever was handed in.
  if (i.addsUp) return "";
  if (i.before.kind === "empty") return say(l, "now empty", "bisher leer");
  if (i.before.kind === "value" && i.mayReadBefore) return say(l, `now ${shownValue(i.unit, i.before.value, ctx)}`, `jetzt ${shownValue(i.unit, i.before.value, ctx)}`);
  if (i.before.kind === "value" || i.before.kind === "exists") return say(l, "a value is there", "ein Wert ist schon da");
  return "";
}

function line(i: RecordSummaryItem, ctx: SummaryContext, several: boolean): string {
  const l = ctx.language;
  const plainShown = formatValue(i.unit, i.value, ctx.style);
  const shown = shownValue(i.unit, i.value, ctx);
  const notes: string[] = [];
  if (i.token !== undefined && i.token !== "" && i.token !== plainShown) notes.push(say(l, `you wrote "${escapeForChannel(i.token, ctx.channel, 24)}"`, `du hast „${escapeForChannel(i.token, ctx.channel, 24)}“ geschrieben`));
  const before = beforeWords(i, ctx);
  if (before) notes.push(before);
  const wait = i.outcome === "wait_for_approval" ? (several ? say(l, "waits for approval", "wartet auf Freigabe") : "") : "";
  if (wait) notes.push(wait);
  if (i.outcome === "may_wait_for_approval" && several) notes.push(say(l, "may wait for approval", "wartet ggf. auf Freigabe"));
  const where = `${name(ctx, i.metricKey, i.metricName)}, ${escapeForChannel(i.periodLabel, ctx.channel, 40)}`;
  const adds = i.addsUp || i.outcome === "added_to_existing";
  const what = adds ? say(l, `adds ${shown} to what is there`, `fügt ${shown} zu dem hinzu, was da ist`) : shown;
  return `${where}: ${what}${notes.length ? ` (${notes.join("; ")})` : ""}`;
}

const approvalSentence = (l: SummaryLanguage) => say(l, "It will wait for approval.", "Es wartet auf Freigabe.");
// Only unusual values are approved here and whether this one is unusual is decided when it is recorded, so nothing firmer is promised.
const mayApprovalSentence = (l: SummaryLanguage) => say(l, "It may wait for approval if it looks unusual.", "Es wartet auf Freigabe, falls der Wert ungewöhnlich wirkt.");

/** The summary of a proposal to record values: plain words from typed fields only, with Yes and No. */
export function summariseRecord(items: readonly RecordSummaryItem[], ctx: SummaryContext): ProposalSummary {
  const l = ctx.language;
  const workspace = ctx.workspaceName ? [`${say(l, "Workspace", "Workspace")}: ${escapeForChannel(ctx.workspaceName, ctx.channel)}`] : [];
  const waits = items.some((i) => i.outcome === "wait_for_approval");
  const mayWait = !waits && items.some((i) => i.outcome === "may_wait_for_approval");
  const yes = items.length > 1 ? say(l, "Yes, record all", "Ja, alle eintragen") : say(l, "Yes, record it", "Ja, eintragen");
  const no = say(l, "No", "Nein");
  if (items.length === 1) {
    const i = items[0];
    const plainShown = formatValue(i.unit, i.value, ctx.style);
  const shown = shownValue(i.unit, i.value, ctx);
    const adds = i.addsUp || i.outcome === "added_to_existing";
    const where = `${name(ctx, i.metricKey, i.metricName)}, ${escapeForChannel(i.periodLabel, ctx.channel, 40)}`;
    const token = i.token !== undefined && i.token !== "" && i.token !== plainShown ? ` ${say(l, `(you wrote "${escapeForChannel(i.token, ctx.channel, 24)}")`, `(du hast „${escapeForChannel(i.token, ctx.channel, 24)}“ geschrieben)`)}` : "";
    const head = adds ? say(l, `Add ${shown} to ${where}?`, `${shown} zu ${where} hinzufügen?`) : say(l, `Record ${shown} for ${where}?`, `${shown} für ${where} eintragen?`);
    const before = beforeWords(i, ctx);
    const text = [`${head}${token}${before ? ` ${before.charAt(0).toUpperCase()}${before.slice(1)}.` : ""}${waits ? ` ${approvalSentence(l)}` : mayWait ? ` ${mayApprovalSentence(l)}` : ""}`, ...workspace].join("\n");
    return { text, yes, no };
  }
  const head = say(l, `${items.length} changes, ready to record:`, `${items.length} Änderungen, bereit zum Eintragen:`);
  const text = [head, ...items.map((i) => line(i, ctx, true)), ...workspace].join("\n");
  return { text, yes, no };
}

/** One value an undo proposal would take back. */
export type UndoSummaryItem = {
  metricKey: string;
  metricName: string;
  periodLabel: string;
  unit: ValueUnit;
  /** The value that stands there, only when the asker may read it. */
  current: BeforeState;
  mayReadCurrent: boolean;
};

/** The summary of a proposal to take back the last recorded value of a Metric and period. */
export function summariseUndo(item: UndoSummaryItem, ctx: SummaryContext): ProposalSummary {
  const l = ctx.language;
  const where = `${name(ctx, item.metricKey, item.metricName)}, ${escapeForChannel(item.periodLabel, ctx.channel, 40)}`;
  const now = item.current.kind === "value" && item.mayReadCurrent ? ` ${say(l, `Now: ${shownValue(item.unit, item.current.value, ctx)}.`, `Jetzt: ${shownValue(item.unit, item.current.value, ctx)}.`)}` : "";
  const workspace = ctx.workspaceName ? [`Workspace: ${escapeForChannel(ctx.workspaceName, ctx.channel)}`] : [];
  const text = [say(l, `Take back the last value of ${where}?${now}`, `Den letzten Wert von ${where} zurücknehmen?${now}`), ...workspace].join("\n");
  return { text, yes: say(l, "Yes, take it back", "Ja, zurücknehmen"), no: say(l, "No", "Nein") };
}
