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

/** A name made safe to stand inside a message of the channel, in the way the channel REALLY carries it: every app gets plain
 * text (Slack in a plain_text block, with its fallback escaped when posted; Telegram with no parse mode; Teams in a text run;
 * WhatsApp as it is), so no mark is added that the person would then see as a stray character, and what is composed is what
 * is read. Input is cleaned and cut first; a link is broken so that no channel makes one of it, except in WhatsApp, whose own
 * cleaning drops a link-like word and so makes the proposal "not shown" (chat-proposal-press.ts) rather than changing it. */
export function escapeForChannel(text: string, channel: SummaryChannel, max = SHOWN_NAME_LENGTH): string {
  const s = cut(collapseName(text), max);
  return channel === "whatsapp" ? s : s.replace(/:\/\//gu, `:/${ZWSP}/`);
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
  if (i.outcome === "may_wait_for_approval" && several) notes.push(say(l, "may wait for approval", "kann auf Freigabe warten"));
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

/** A change to many Metrics with every name Ziffr resolved itself (spec 0138); only the fields of its kind are set. */
export type BulkChangeWords = {
  change: string;
  mode?: "add" | "remove";
  names?: readonly string[];
  person?: string;
  /** The person does not sign in (a Contact): the Submitter warning says so. */
  contact?: boolean;
  group?: string;
  role?: "viewer" | "editor";
  askNow?: boolean;
  /** The Workflow's name; null takes it off. */
  workflow?: string | null;
  period?: string;
  unit?: string;
  format?: string;
  polarity?: string;
  targetMin?: number | null;
  targetMax?: number | null;
  allowedMin?: number | null;
  allowedMax?: number | null;
  submissionRule?: string;
  askForNote?: string;
  acceptsFuture?: boolean;
};

/** One Metric of the "What happens" list. `name` is null for one the asker does not see. */
export type BulkSummaryRow = { name: string | null; key: string; outcome: "change" | "already" | "cannot"; reason?: string; hasValues?: boolean; note?: string; /** An open Total: whoever it is shared with learns its sums. */ openTotal?: boolean };

const PERIODS_DE: Record<string, string> = { day: "Tag", week: "Woche", month: "Monat", quarter: "Quartal", year: "Jahr" };

/** The change itself in one sentence, from typed fields. */
function changeWords(c: BulkChangeWords, ctx: SummaryContext): string {
  const l = ctx.language;
  const esc = (v: string) => escapeForChannel(v, ctx.channel, 80);
  const add = c.mode !== "remove";
  const who = c.group !== undefined ? say(l, `the Group ${esc(c.group)}`, `die Gruppe ${esc(c.group)}`) : esc(c.person ?? "");
  const range = (min: number | null | undefined, max: number | null | undefined) => {
    const one = (v: number | null | undefined) => (v === undefined ? say(l, "unchanged", "unverändert") : v === null ? say(l, "none", "keine") : String(v));
    return say(l, `low ${one(min)}, high ${one(max)}`, `unten ${one(min)}, oben ${one(max)}`);
  };
  switch (c.change) {
    case "tags": {
      const tags = (c.names ?? []).map((n) => `"${esc(n)}"`).join(", ");
      return add ? say(l, `Add the Tags ${tags}`, `Tags ${tags} hinzufügen`) : say(l, `Remove the Tags ${tags}`, `Tags ${tags} entfernen`);
    }
    case "archive": return say(l, "Archive", "Archivieren");
    case "restore": return say(l, "Restore from the archive", "Aus dem Archiv zurückholen");
    case "submitters": {
      const ask = c.askNow && add ? say(l, " and send them one message now", " und jetzt eine Nachricht senden") : "";
      return add ? say(l, `Add ${who} as Submitter${ask}`, `${who} als Submitter hinzufügen${ask}`) : say(l, `Remove ${who} as Submitter`, `${who} als Submitter entfernen`);
    }
    case "access": return add
      ? say(l, `Give ${who} ${c.role ?? "viewer"} access`, `${who} ${c.role === "editor" ? "Bearbeiten" : "Ansehen"} erlauben`)
      : say(l, `Remove the access of ${who}`, `Zugriff von ${who} entfernen`);
    case "workflow": return c.workflow == null ? say(l, "Take the Workflow off", "Den Workflow entfernen") : say(l, `Use the Workflow "${esc(c.workflow)}"`, `Den Workflow „${esc(c.workflow)}“ verwenden`);
    case "period": return say(l, `Set the period to ${esc(c.period ?? "")}`, `Zeitraum auf ${PERIODS_DE[c.period ?? ""] ?? esc(c.period ?? "")} setzen`);
    case "numbers": {
      const parts = [
        c.unit !== undefined ? say(l, `unit "${esc(c.unit)}"`, `Einheit „${esc(c.unit)}“`) : "",
        c.format !== undefined ? say(l, `format ${esc(c.format)}`, `Format ${esc(c.format)}`) : "",
        c.polarity !== undefined ? (c.polarity === "higher" ? say(l, "higher is better", "höher ist besser") : c.polarity === "lower" ? say(l, "lower is better", "niedriger ist besser") : say(l, "a range is best", "ein Bereich ist am besten")) : "",
      ].filter(Boolean).join(", ");
      return say(l, `Set ${parts}`, `Setzen: ${parts}`);
    }
    case "targets": return say(l, `Set the Target Range: ${range(c.targetMin, c.targetMax)}`, `Zielbereich setzen: ${range(c.targetMin, c.targetMax)}`);
    case "allowed": return say(l, `Set the Allowed range: ${range(c.allowedMin, c.allowedMax)}`, `Erlaubten Bereich setzen: ${range(c.allowedMin, c.allowedMax)}`);
    case "collecting": {
      const RULES: Record<string, [string, string]> = { reject: ["keep the first value", "den ersten Wert behalten"], overwrite: ["the newest value wins", "der neueste Wert zählt"], add: ["add values up", "Werte addieren"], keep_both: ["keep every value", "jeden Wert behalten"], average: ["take the average", "Durchschnitt bilden"], min: ["take the lowest", "den niedrigsten nehmen"], max: ["take the highest", "den höchsten nehmen"] };
      const NOTES: Record<string, [string, string]> = { always: ["always ask for a note", "immer nach einer Notiz fragen"], off_target_or_unusual: ["ask for a note when off target or unusual", "bei Abweichung nach einer Notiz fragen"], never: ["never ask for a note", "nie nach einer Notiz fragen"] };
      const parts = [
        c.submissionRule !== undefined ? say(l, ...(RULES[c.submissionRule] ?? [esc(c.submissionRule), esc(c.submissionRule)])) : "",
        c.askForNote !== undefined ? say(l, ...(NOTES[c.askForNote] ?? [esc(c.askForNote), esc(c.askForNote)])) : "",
        c.acceptsFuture === undefined ? "" : c.acceptsFuture ? say(l, "accept values for future periods", "Werte für künftige Zeiträume annehmen") : say(l, "no values for future periods", "keine Werte für künftige Zeiträume"),
      ].filter(Boolean).join(", ");
      return say(l, `Change how values are collected: ${parts}`, `Erfassung ändern: ${parts}`);
    }
    default: return say(l, "Change", "Ändern");
  }
}

/** What adding a Submitter or access lets the person see, in the app's words (PeopleConfirm in metric-changes-people.tsx). */
function sightWords(c: BulkChangeWords, will: readonly BulkSummaryRow[], ctx: SummaryContext): string[] {
  const l = ctx.language;
  if (c.mode === "remove" || (c.change !== "submitters" && c.change !== "access") || !will.length) return [];
  const who = escapeForChannel(c.group ?? c.person ?? "", ctx.channel, 80);
  const lines: string[] = [];
  if (c.change === "submitters") {
    lines.push(c.contact
      ? say(l, `${who} does not sign in. ${who} can be asked for the values of these Metrics and send them in.`, `${who} meldet sich nicht an. ${who} kann nach den Werten dieser Kennzahlen gefragt werden und sie einsenden.`)
      : say(l, `${who} will see these Metrics, with their values and history, and can send in their values.`, `${who} sieht dann diese Kennzahlen mit Werten und Verlauf und kann Werte einsenden.`));
  }
  if (will.some((r) => r.openTotal)) lines.push(say(l, "One of them is an open Total: whoever you share it with learns its sums, also without seeing the Metrics it adds up.", "Eine davon ist eine offene Summe: Wer sie sehen darf, erfährt ihre Summen, auch ohne die addierten Kennzahlen zu sehen."));
  return lines;
}

/** The summary of a proposal to change many Metrics (spec 0138): the change, then the "What happens" list with every name, so a
 * yes confirms nothing the person did not read (a list too long for the chat is not shown at all, chat-proposal-press.ts). */
export function summariseChanges(change: BulkChangeWords, rows: readonly BulkSummaryRow[], ctx: SummaryContext): ProposalSummary {
  const l = ctx.language;
  const named = (r: BulkSummaryRow) => (r.name === null ? say(l, "one that was not found", "eine nicht gefundene") : name(ctx, r.key, r.name));
  const will = rows.filter((r) => r.outcome === "change");
  const already = rows.filter((r) => r.outcome === "already");
  const cannot = rows.filter((r) => r.outcome === "cannot");
  const extra = (r: BulkSummaryRow) => {
    const notes = [r.hasValues ? say(l, "has values", "hat Werte") : "", r.note ? escapeForChannel(r.note, ctx.channel, 160) : ""].filter(Boolean);
    return notes.length ? ` (${notes.join("; ")})` : "";
  };
  const text = [
    `${changeWords(change, ctx)}?`,
    ...(change.change === "access" && change.mode !== "remove" && change.role === "editor" ? [say(l, `EDITOR ACCESS: they will be able to change these ${will.length} Metrics, not only see them.`, `BEARBEITEN: Damit können diese ${will.length} Kennzahlen geändert werden, nicht nur angesehen.`)] : []),
    ...sightWords(change, will, ctx),
    say(l, `Changes (${will.length}):`, `Wird geändert (${will.length}):`),
    ...will.map((r) => `- ${named(r)}${extra(r)}`),
    ...(already.length ? [say(l, `Already so (${already.length}): ${already.map(named).join(", ")}`, `Schon so (${already.length}): ${already.map(named).join(", ")}`)] : []),
    ...(cannot.length ? [say(l, `Cannot change (${cannot.length}):`, `Nicht änderbar (${cannot.length}):`), ...cannot.map((r) => `- ${named(r)}${r.reason ? `: ${escapeForChannel(r.reason, ctx.channel, 160)}` : ""}`)] : []),
    say(l, "There is no undo: to take it back, ask for the opposite change.", "Es gibt kein Rückgängig: Bitte dann um die umgekehrte Änderung."),
    ...(ctx.workspaceName ? [`Workspace: ${escapeForChannel(ctx.workspaceName, ctx.channel)}`] : []),
  ].join("\n");
  return { text, yes: say(l, "Yes, change them", "Ja, ändern"), no: say(l, "No", "Nein") };
}
