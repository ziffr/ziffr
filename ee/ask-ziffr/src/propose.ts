// The `propose_*` tools of Ask Ziffr in chat (GLOSSARY: Chat Proposal, Ask Ziffr; spec 0123, "The design" steps 1 to 3 and ticket 7;
// spec 0138: a change to many Metrics, where the summary lists every Metric and any person, Group, Workflow or Tag must be named in the message).
// A call by the model changes nothing: it makes at most one Chat Proposal for the person to confirm. Everything the model gives is
// untrusted: shapes and sizes are checked here; the Metric is resolved by Ziffr from the Metrics the ASKER may write; the numbers must
// come from ONE token of this turn's message of the person (`checkProposedNumbers`), an undo must name its Metric in that message
// (`checkNamedTarget`); the summary is composed by Ziffr from typed fields (`chat-proposal-summary.ts`), never from model words.
// What the model gets back is one fixed sentence or a plain failure, never a figure, a summary, an id or the confirm payload.
// Everything outside (the writable Metrics, the clock, the period code, the switch, the core's create) is a dependency, so this is tested
// without a database; `propose-real.ts` holds the real one.
import type { Actor } from "@ziffr/core/actor";
import { isPeriodWord } from "@ziffr/core/period-words";
import { checkNamedTarget, checkProposedNumbers, checkTypedNumbers, foldText, namedKeys, MAX_PROPOSAL_VALUES, type NumberCheckResult } from "@ziffr/core/chat-proposal-check";
import { Forbidden, Refused } from "@ziffr/core/actor";
import type { ApiMetricChanges, MetricChangesInput } from "@ziffr/core/api-metric-changes";
import type { ChatChangeTargets } from "@ziffr/core/chat-change-targets";
import { escapeForChannel, summariseChanges, summariseRecord, summariseUndo, type BulkChangeWords, type ProposalSummary, type RecordSummaryItem, type SummaryChannel, type SummaryLanguage } from "@ziffr/core/chat-proposal-summary";
import type { ChatRecordState } from "@ziffr/core/chat-proposal-state";
import type { ChatProposalApp, NewChatProposal } from "@ziffr/core/chat-proposals";
import type { ValueUnit } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { YearStart } from "@ziffr/core/periods";

/** What a chat app tells about the message that started this turn: the proposal is tied to it, and only its text counts for the checks. */
export type ProposalSource = { app: ChatProposalApp; conversationId: string; messageId: string };

/** A Metric the asker may write, as Ziffr's own record has it (never the model's text). */
export type WritableMetric = { slug: string; name: string; otherNames: readonly string[]; percent: boolean; unit: ValueUnit };

/** What is needed from outside. */
export type ProposeEnv = {
  /** Plain words for "chat writes are not allowed for this person now" (switch, block, trial), else null. Asked before anything is made. */
  chatWrites(actor: Actor): Promise<string | null>;
  /** Plain words for "recording a value in chat is off" (Quick add of the Workspace), else null. Asked for a value to record, not for an undo. */
  recording(actor: Actor): Promise<string | null>;
  /** The Metrics the asker may write from this chat app (those that take its Source), with their Other Names; `anySource` lists every Metric the asker writes (an undo). */
  writable(actor: Actor, app: ChatProposalApp, opts?: { anySource?: boolean }): Promise<WritableMetric[]>;
  /** How the Workspace writes numbers and dates today, for the checks and the summary. */
  context(actor: Actor): Promise<{ style: NumberStyle; today: string; yearStart: YearStart; workspaceName?: string }>;
  /** A period word or a day of this Metric as its period's first day and label, or the words that refuse it. */
  period(actor: Actor, metric: WritableMetric, period: string): Promise<{ ok: true; start: string; label: string } | { ok: false; words: string }>;
  /** The periods of this Metric (first days) that the person's message itself names, read with Ziffr's own period reader. */
  periodsNamed(actor: Actor, metric: WritableMetric, message: string): Promise<string[]>;
  /** What recording would meet now, read as the asker: what stands there (only what they may read), whether it adds up, whether it waits for approval; or the words that refuse it. */
  recordState(actor: Actor, metric: WritableMetric, start: string): Promise<ChatRecordState>;
  /** The recording an undo would take back, as the asker may undo it now (the latest period when `start` is null), or null where there is none. */
  undoTarget(actor: Actor, metric: WritableMetric, start: string | null): Promise<{ recording: number; period: string; label: string } | null>;
  /** The people, Groups and own Workflows a change to many may name (never given to the model). */
  targets(actor: Actor): Promise<ChatChangeTargets>;
  /** What a change to many Metrics would do ("What happens"): always a dry run, so it writes nothing. */
  plan(actor: Actor, input: MetricChangesInput): Promise<ApiMetricChanges>;
  /** Makes the proposal through the core, as the asker (caps count there). */
  create(actor: Actor, input: NewChatProposal): Promise<{ ok: true; id: string } | { ok: false; words: string }>;
};

/** What one `propose_` call came to. `result` is what the model is told; `end` is Ziffr's own words that end the turn. */
export type ProposeOutcome =
  | { kind: "proposal"; proposalId: string; summary: ProposalSummary; result: string }
  | { kind: "ask"; words: string }
  | { kind: "retry"; result: string };

/** The only thing the model is told after a proposal: no figure, no summary, no id. */
export const PROPOSAL_PREPARED = "Proposal prepared, waiting for the person. Say nothing more.";
/** Ziffr's one line that ends the turn after a proposal (the summary with its buttons is sent by the chat app). */
export const proposalLine = (language: SummaryLanguage): string =>
  language === "de" ? "Ich habe das vorbereitet. Bitte prüfe es und tippe auf Ja oder Nein." : "I have prepared this. Please check it and tap Yes or No.";

const say = (l: SummaryLanguage, en: string, de: string) => (l === "de" ? de : en);
const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A period as the model gives it: a day, a Ziffr period word, or the person's own words ("August"): a short plain string; the words are never resolved, only matched with the person's message. */
const periodOk = (v: string): boolean => v.trim().length >= 1 && v.length <= 40 && /^[\p{L}\p{N} .,'’\/-]+$/u.test(v);
/** Whether a period is the person's own words (neither a day nor a Ziffr period word): Ziffr then takes the period from the message itself. */
const ownWords = (v: string): boolean => !DAY.test(v) && !isPeriodWord(v);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** The fixed question or refusal Ziffr asks the person where the number check says no. Names are never repeated from the model's text. */
function refusalWords(r: Exclude<NumberCheckResult, { ok: true }>, l: SummaryLanguage): string {
  switch (r.reason) {
    case "ambiguous_style": return say(l, `Do you mean ${r.asGroup} or ${r.asDecimal}?`, `Meinst du ${r.asGroup} oder ${r.asDecimal}?`);
    case "metric_not_named": return say(l, "Which Metric?", "Welche Kennzahl?");
    case "no_number": return say(l, "Which number should I record?", "Welche Zahl soll ich eintragen?");
    case "date_or_year": return say(l, "I read that as a date or a year, not a value. Which number do you mean?", "Das lese ich als Datum oder Jahr, nicht als Wert. Welche Zahl meinst du?");
    case "too_many": return say(l, `I can prepare at most ${MAX_PROPOSAL_VALUES} values at once.`, `Ich kann höchstens ${MAX_PROPOSAL_VALUES} Werte auf einmal vorbereiten.`);
    case "message_too_long": return say(l, "That message is too long for me to check. Send fewer values.", "Die Nachricht ist zu lang zum Prüfen. Schicke weniger Werte.");
    case "scale_unsupported": return say(l, "I can't read that scale. Please write the full number.", "Diese Größenangabe kann ich nicht lesen. Bitte schreibe die ganze Zahl.");
    case "percent_not_allowed": return say(l, "That Metric is not a percentage. Please write the number without %.", "Diese Kennzahl ist kein Prozentwert. Bitte schreibe die Zahl ohne %.");
    case "sign_differs": return say(l, "Please write the number again, with its sign.", "Bitte schreibe die Zahl noch einmal, mit Vorzeichen.");
    default: return say(l, "I could not match the numbers to your Metrics. Please say each one again, like: Revenue 42.", "Ich konnte die Zahlen nicht zuordnen. Bitte nenne jede noch einmal, zum Beispiel: Umsatz 42.");
  }
}

const whichPeriod = (l: SummaryLanguage) => say(l, "Which period?", "Welcher Zeitraum?");
const NOT_FOUND = "That Metric was not found.";
const BAD_INPUT = "That input was not valid.";

type RawItem = { slug: string | null; words: string | null; value: number; period: string | undefined };

/** Reads the model's `propose_record_values` input into typed items, or null where its shape is wrong. Notes, breakdowns and keys are not taken. */
function readRecordInput(input: unknown): RawItem[] | { tooMany: true } | null {
  if (!isRecord(input) || !Array.isArray(input.values) || input.values.length < 1) return null;
  if (input.values.length > MAX_PROPOSAL_VALUES) return { tooMany: true };
  const out: RawItem[] = [];
  for (const raw of input.values) {
    if (!isRecord(raw)) return null;
    // A breakdown changes what is recorded: not part of the first release in chat.
    if (raw.breakdown !== undefined) return null;
    const slug = typeof raw.slug === "string" && SLUG.test(raw.slug) ? raw.slug : null;
    const words = typeof raw.metric_words === "string" && raw.metric_words.trim().length > 0 && raw.metric_words.length <= 200 ? raw.metric_words.trim() : null;
    if ((slug === null) === (words === null)) return null;
    if (typeof raw.value !== "number" || !Number.isFinite(raw.value)) return null;
    const period = raw.period === undefined ? undefined : typeof raw.period === "string" && periodOk(raw.period) ? raw.period.trim() : null;
    if (period === null) return null;
    out.push({ slug, words, value: raw.value, period });
  }
  return out;
}

/** The Metric a slug or the person's words stand for among the writable ones: exactly one, else null. */
function resolve(writable: readonly WritableMetric[], slug: string | null, words: string | null): WritableMetric | null {
  if (slug !== null) return writable.find((m) => m.slug === slug) ?? null;
  const want = foldText(words ?? "");
  const hits = writable.filter((m) => [m.name, ...m.otherNames].some((n) => foldText(n) === want));
  return hits.length === 1 ? hits[0] : null;
}

/** One `propose_record_values` or `propose_undo_value` call. `message` is THIS turn's message of the person and nothing else. */
export async function propose(env: ProposeEnv, actor: Actor, source: ProposalSource, message: string, language: SummaryLanguage, name: string, input: unknown): Promise<ProposeOutcome> {
  const off = await env.chatWrites(actor);
  if (off) return { kind: "ask", words: off };
  if (name === "propose_change_metrics") return proposeChanges(env, actor, source, message, language, input);
  const [writable, ctx] = await Promise.all([env.writable(actor, source.app, { anySource: name === "propose_undo_value" }), env.context(actor)]);
  const channel: SummaryChannel = source.app;
  const summaryCtx = { language, channel, style: ctx.style, writable: writable.map((m) => ({ key: m.slug, name: m.name })), workspaceName: ctx.workspaceName };
  if (name === "propose_record_values") return proposeRecord(env, actor, source, message, language, input, writable, ctx, summaryCtx);
  if (name === "propose_undo_value") return proposeUndo(env, actor, source, message, language, input, writable, summaryCtx);
  return { kind: "retry", result: "There is no such tool." };
}

type Ctx = Awaited<ReturnType<ProposeEnv["context"]>>;
type SummaryCtx = Parameters<typeof summariseRecord>[1];

async function proposeRecord(env: ProposeEnv, actor: Actor, source: ProposalSource, message: string, l: SummaryLanguage, input: unknown, writable: WritableMetric[], ctx: Ctx, summaryCtx: SummaryCtx): Promise<ProposeOutcome> {
  const noRecording = await env.recording(actor);
  if (noRecording) return { kind: "ask", words: noRecording };
  const items = readRecordInput(input);
  if (items === null) return { kind: "retry", result: BAD_INPUT };
  if ("tooMany" in items) return { kind: "ask", words: refusalWords({ ok: false, reason: "too_many" }, l) };
  const metrics: WritableMetric[] = [];
  for (const i of items) {
    // A Metric the asker may not write is "not found", the same as one that does not exist (spec 0123, privacy).
    const m = resolve(writable, i.slug, i.words);
    if (!m) return { kind: "retry", result: NOT_FOUND };
    metrics.push(m);
  }
  const checked = checkProposedNumbers(
    { message, style: ctx.style, today: ctx.today, yearStart: ctx.yearStart, metrics: writable.map((m) => ({ key: m.slug, names: [m.name, ...m.otherNames], percent: m.percent })) },
    items.map((i, at) => ({ metric: metrics[at].slug, value: i.value })),
  );
  if (!checked.ok) return { kind: "ask", words: refusalWords(checked, l) };
  const args: { items: { metric: string; value: number; period: string }[] } = { items: [] };
  const seenItems: { metric: string; period: string; seen: "empty" | "value" | "unknown"; value?: number }[] = [];
  const summaryItems: RecordSummaryItem[] = [];
  for (let at = 0; at < items.length; at++) {
    const m = metrics[at];
    // The period comes from the person's words, never from the model alone: the model's period counts only where the message names the same one; with no period in the message the current one is meant.
    let given = items[at].period;
    const named = await env.periodsNamed(actor, m, message);
    // The model passed the person's own words ("August"): they count only as what the person's message itself names, and only where it names exactly one.
    if (given !== undefined && ownWords(given)) {
      if (named.length !== 1) return { kind: "ask", words: whichPeriod(l) };
      given = named[0];
    }
    // No period from the model while the message names one: ask. "current" is resolved like any word and counts where the message names that very period ("this month").
    if (given === undefined && named.length > 0) return { kind: "ask", words: whichPeriod(l) };
    const p = await env.period(actor, m, given ?? "current");
    if (!p.ok) return { kind: "ask", words: p.words };
    if (given !== undefined && named.length > 0 && !named.includes(p.start)) return { kind: "ask", words: whichPeriod(l) };
    if (given !== undefined && given !== "current" && named.length === 0) return { kind: "ask", words: whichPeriod(l) };
    // What stands there now, as the asker may read it (never a value they may not), so the summary and the executor's stale check say the truth.
    const state = await env.recordState(actor, m, p.start);
    if (!state.ok) return { kind: "ask", words: state.words };
    args.items.push({ metric: m.slug, value: checked.values[at].value, period: p.start });
    seenItems.push({ metric: m.slug, period: p.start, ...state.seen });
    summaryItems.push({ metricKey: m.slug, metricName: m.name, periodLabel: p.label, value: checked.values[at].value, token: checked.values[at].token, unit: m.unit, before: state.before, mayReadBefore: state.mayReadBefore, addsUp: state.addsUp, outcome: state.waits ? "wait_for_approval" : state.mayWait ? "may_wait_for_approval" : state.addsUp ? "added_to_existing" : "recorded" });
  }
  const summary = summariseRecord(summaryItems, summaryCtx);
  const before = { items: seenItems };
  const made = await env.create(actor, { app: source.app, conversationId: source.conversationId, sourceMessageId: source.messageId, kind: "record_values", args, before, values: args.items.length });
  if (!made.ok) return { kind: "ask", words: made.words };
  return { kind: "proposal", proposalId: made.id, summary, result: PROPOSAL_PREPARED };
}

async function proposeUndo(env: ProposeEnv, actor: Actor, source: ProposalSource, message: string, l: SummaryLanguage, input: unknown, writable: WritableMetric[], summaryCtx: SummaryCtx): Promise<ProposeOutcome> {
  if (!isRecord(input) || typeof input.slug !== "string" || !SLUG.test(input.slug) || (input.period !== undefined && !(typeof input.period === "string" && periodOk(input.period)))) return { kind: "retry", result: BAD_INPUT };
  const m = writable.find((w) => w.slug === input.slug);
  if (!m) return { kind: "retry", result: NOT_FOUND };
  // The Metric must be named by the person in THIS message: "take it back" alone proposes nothing.
  const named = checkNamedTarget(message, writable.map((w) => ({ key: w.slug, names: [w.name, ...w.otherNames] })), m.slug);
  if (!named.ok) return { kind: "ask", words: named.reason === "message_too_long" ? refusalWords({ ok: false, reason: "message_too_long" }, l) : say(l, "Which Metric?", "Welche Kennzahl?") };
  // A period word of the message, else the last recorded period: the model's own period counts only where the message names the same one.
  const periods = await env.periodsNamed(actor, m, message);
  let start: string | null = null;
  if (periods.length) {
    if (typeof input.period !== "string") return { kind: "ask", words: whichPeriod(l) };
    // The person's own words are settled by the message itself, as for a value.
    if (ownWords(input.period) && periods.length !== 1) return { kind: "ask", words: whichPeriod(l) };
    const p = await env.period(actor, m, ownWords(input.period) ? periods[0] : input.period);
    if (!p.ok) return { kind: "ask", words: p.words };
    if (!periods.includes(p.start)) return { kind: "ask", words: whichPeriod(l) };
    start = p.start;
  }
  // The recording the asker may undo, found now as them: the executor needs its id, and nothing here shows it.
  const target = await env.undoTarget(actor, m, start);
  if (!target) return { kind: "ask", words: say(l, "There is nothing of yours to take back there.", "Es gibt dort nichts von dir zurückzunehmen.") };
  const args = { metric: m.slug, period: target.period, recording: target.recording };
  const summary = summariseUndo({ metricKey: m.slug, metricName: m.name, periodLabel: target.label, unit: m.unit, current: { kind: "unknown" }, mayReadCurrent: false }, summaryCtx);
  const made = await env.create(actor, { app: source.app, conversationId: source.conversationId, sourceMessageId: source.messageId, kind: "undo_value", args, before: { items: [{ metric: m.slug, period: target.period, seen: "unknown" }] }, values: 1 });
  if (!made.ok) return { kind: "ask", words: made.words };
  return { kind: "proposal", proposalId: made.id, summary, result: PROPOSAL_PREPARED };
}

const CHANGE_FIELDS = ["mode", "names", "role", "ask_now", "period", "unit", "format", "polarity", "target_min", "target_max", "allowed_min", "allowed_max", "submission_rule", "ask_for_note", "accepts_future_periods"] as const;
const ME = ["me", "myself", "mich", "mir", "ich"];

// What the person's own words must hold before a model-chosen field takes its stronger value (spec 0138).
const word = (body: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${body})(?![\\p{L}\\p{N}])`, "iu");
const EDITOR = word("editors?|edit(?:ing)?(?: access| rights)?|bearbeit\\p{L}*");
const ASK = word("ask\\p{L}*|frag\\p{L}*");
const NOW = word("now|right away|immediately|jetzt|sofort|gleich");
const REMOVE = word("remove\\p{L}*|delete\\p{L}*|clear|drop|stop|without|none|no workflow|(?:take|switch|turn)\\b[^\\n]{0,80}\\b(?:off|out|away)|entfern\\p{L}*|lösch\\p{L}*|ohne|kein\\p{L}*|raus|weg|(?:nimm|nehm\\p{L}*)\\b[^\\n]{0,80}\\b(?:aus|raus|weg|ab)");
const EXCEPT = word("except|but not|außer|ausser|ohne die|nicht die");
const ALL = word("(?:all|every)(?: of)?(?: my| the)? (?:metrics?|numbers?)|alle[n]?(?: meine[rn]?)? (?:metriken|kennzahlen|zahlen)");
const MINE = word("my|meine[rn]?");
const escapeRe = (t: string) => t.replace(/[\^$\\.*+?()[\]{}|]/g, "\\$&");

/** Whether `typed` is one whole name the message holds: on word boundaries, and not only as part of a longer known name. */
function typedIn(message: string, typed: string, known: readonly { key: string; names: readonly string[] }[]): boolean {
  if (!foldText(typed)) return false;
  const same = known.filter((k) => k.names.some((n) => foldText(n) === foldText(typed)));
  return namedKeys(message, same.length ? known : [...known, { key: "typed", names: [typed] }]).has(same[0]?.key ?? "typed");
}

/** The one person, Group or Workflow the typed words AND the message stand for, else null (none, or more than one). */
function named<T extends { id: string | number; name: string }>(message: string, typed: string, list: readonly T[], firstNames = false): T | null {
  const want = foldText(typed);
  if (!want) return null;
  const inText = namedKeys(message, list.map((x) => ({ key: String(x.id), names: firstNames ? [x.name, x.name.split(" ")[0] ?? ""] : [x.name] })));
  const whole = list.filter((x) => foldText(x.name) === want);
  const fits = whole.length ? whole : firstNames ? list.filter((x) => foldText(x.name.split(" ")[0] ?? "") === want) : [];
  return fits.length === 1 && inText.has(String(fits[0].id)) ? fits[0] : null;
}

/** The slugs the message means, resolved by Ziffr: all Metrics or all with a Tag (then Ziffr's own list, not the model's), else
 * only Metrics the message names. Null when the model chose one the person did not. */
function chosenMetrics(message: string, targets: ChatChangeTargets, others: ReadonlyMap<string, readonly string[]>, asked: readonly string[]): string[] | null {
  const byName = namedKeys(message, [
    ...targets.metrics.map((m) => ({ key: m.slug, names: [m.name, ...(others.get(m.slug) ?? [])] })),
    ...targets.people.map((p) => ({ key: `person:${p.id}`, names: [p.name] })),
    ...targets.groups.map((g) => ({ key: `group:${g.id}`, names: [g.name] })),
  ]);
  if (!EXCEPT.test(message)) {
    const tag = [...new Set(targets.metrics.flatMap((m) => m.tags))].find((t) => {
      const q = `["“„']?${escapeRe(t)}["“”']?`;
      return word(`(?:tagged|with (?:the )?tag|mit (?:dem )?tag) ${q}|(?:all|every|alle[n]?)(?: of)?(?: the| my| meine[rn]?)? ${q}[ -](?:metrics|numbers|metriken|kennzahlen|zahlen)`).test(message);
    });
    if (tag) return targets.metrics.filter((m) => m.tags.includes(tag) || byName.has(m.slug)).map((m) => m.slug);
    const all = ALL.exec(message);
    // "all metrics of Anna" or "all metrics tagged x" with a Tag nobody has: not all of them.
    if (all && !/^\s*(?:tagged|with|of|from|owned|by|in|mit|von|aus)(?!\p{L})/iu.test(message.slice(all.index + all[0].length))) {
      const mine = MINE.test(all[0]);
      return targets.metrics.filter((m) => !mine || m.mine || byName.has(m.slug)).map((m) => m.slug);
    }
  }
  return asked.every((s) => byName.has(s)) ? [...asked] : null;
}

/** `propose_change_metrics` (spec 0138): the same "What happens" list as the app, made by a dry run; nothing is written here. */
async function proposeChanges(env: ProposeEnv, actor: Actor, source: ProposalSource, message: string, l: SummaryLanguage, input: unknown): Promise<ProposeOutcome> {
  if (!isRecord(input) || typeof input.change !== "string" || !Array.isArray(input.metrics) || input.metrics.length < 1 || input.metrics.length > 200
    || !input.metrics.every((s) => typeof s === "string" && SLUG.test(s))) return { kind: "retry", result: BAD_INPUT };
  const args: Record<string, unknown> = { change: input.change, metrics: [...new Set(input.metrics as string[])] };
  for (const f of CHANGE_FIELDS) if (input[f] !== undefined) args[f] = input[f];
  // The stronger choice only when the person's words ask for it.
  if (args.mode === "remove" && !REMOVE.test(message)) return { kind: "ask", words: say(l, "Should I add or remove?", "Soll ich hinzufügen oder entfernen?") };
  if (input.change === "access") args.role = args.role === "editor" && EDITOR.test(message) ? "editor" : "viewer";
  if (args.ask_now !== undefined) args.ask_now = args.ask_now === true && ASK.test(message) && NOW.test(message);
  const [targets, writable, ctx] = await Promise.all([env.targets(actor), env.writable(actor, source.app, { anySource: true }), env.context(actor)]);
  const chosen = chosenMetrics(message, targets, new Map(writable.map((m) => [m.slug, m.otherNames])), args.metrics as string[]);
  if (!chosen?.length || chosen.length > 200) return { kind: "ask", words: say(l, "Which Metrics? Name each one, or say all Metrics or all with a Tag.", "Welche Kennzahlen? Nenne jede einzeln, oder sag alle Kennzahlen oder alle mit einem Tag.") };
  args.metrics = chosen;
  const limits = (input.change === "targets" ? ["target_min", "target_max"] : input.change === "allowed" ? ["allowed_min", "allowed_max"] : []).flatMap((f) => (args[f] === undefined ? [] : [args[f]]));
  if (limits.some((v) => v !== null && !(typeof v === "number" && Number.isFinite(v)))) return { kind: "retry", result: BAD_INPUT };
  const typedNumbers = limits.filter((v): v is number => v !== null);
  const percent = chosen.every((s) => writable.find((m) => m.slug === s)?.percent);
  if ((limits.includes(null) && !REMOVE.test(message)) || !checkTypedNumbers({ message, style: ctx.style, today: ctx.today, yearStart: ctx.yearStart }, typedNumbers, percent)) {
    return { kind: "ask", words: say(l, "Please write the numbers of the range as they should be.", "Bitte schreib die Zahlen des Bereichs so, wie sie sein sollen.") };
  }
  const words: BulkChangeWords = {
    change: input.change, mode: args.mode === "remove" ? "remove" : "add", role: args.role === "editor" ? "editor" : "viewer", askNow: args.ask_now === true,
    period: args.period as string | undefined, unit: args.unit as string | undefined, format: args.format as string | undefined, polarity: args.polarity as string | undefined,
    targetMin: args.target_min as number | null | undefined, targetMax: args.target_max as number | null | undefined, allowedMin: args.allowed_min as number | null | undefined, allowedMax: args.allowed_max as number | null | undefined,
    submissionRule: args.submission_rule as string | undefined, askForNote: args.ask_for_note as string | undefined, acceptsFuture: args.accepts_future_periods as boolean | undefined,
  };
  // A Tag, person, Group or Workflow is taken only when the person typed it in THIS message: nothing a tool result says can choose one.
  if (input.change === "tags") {
    if (!Array.isArray(args.names) || !args.names.every((n) => typeof n === "string" && n.length <= 100)) return { kind: "retry", result: BAD_INPUT };
    const known = targets.metrics.map((m) => ({ key: m.slug, names: [m.name] }));
    const tagged = new Set(targets.metrics.flatMap((m) => m.tags.map(foldText)));
    if (!(args.names as string[]).every((n) => (tagged.has(foldText(n)) && namedKeys(message, [{ key: "tag", names: [n] }]).has("tag")) || typedIn(message, n, known))) return { kind: "ask", words: say(l, "Which Tag?", "Welches Tag?") };
    words.names = args.names as string[];
  }
  if (input.change === "submitters" || input.change === "access" || input.change === "workflow") {
    const off = input.change === "workflow" && input.workflow === null;
    const key = input.change === "workflow" ? "workflow" : input.change === "access" && input.group !== undefined ? "group" : "person";
    const ask = key === "workflow" ? say(l, "Which of your Workflows?", "Welcher deiner Workflows?") : key === "group" ? say(l, "Which Group?", "Welche Gruppe?") : say(l, "Which person?", "Welche Person?");
    if (off) {
      if (!REMOVE.test(message) || !/workflow|ablauf/iu.test(message)) return { kind: "ask", words: ask };
      args.workflow = null;
      words.workflow = null;
    } else {
      const typed = input[key];
      if (typeof typed !== "string" || !typed.trim() || typed.length > 100) return { kind: "ask", words: ask };
      if (key === "person") {
        // "me" is the asker, only as a word of its own; a person is found only when exactly one fits.
        const self = ME.includes(foldText(typed)) && namedKeys(message, [{ key: "me", names: ME }, ...targets.people.map((x) => ({ key: x.id, names: [x.name] }))]).has("me");
        const p = self ? targets.people.find((x) => x.id === actor.personId) ?? null : named(message, typed, targets.people, true);
        if (!p) return { kind: "ask", words: ask };
        args.person = p.id;
        words.person = p.name;
      } else {
        const hit = named<{ id: number; name: string }>(message, typed, key === "group" ? targets.groups : targets.workflows);
        if (!hit) return { kind: "ask", words: ask };
        args[key] = hit.id;
        words[key] = hit.name;
      }
    }
  }
  let plan: ApiMetricChanges;
  let confirmed: string[];
  try {
    plan = await env.plan(actor, { ...(args as unknown as MetricChangesInput), dry_run: true });
    // Metrics with values change only when confirmed: the summary marks them, so the person's yes covers them.
    confirmed = plan.metrics.filter((m) => m.needs_confirmation).map((m) => m.metric);
    if (confirmed.length) plan = await env.plan(actor, { ...(args as unknown as MetricChangesInput), confirmed, dry_run: true });
  } catch (e) {
    // The core's own words: what is not allowed, or what input is missing.
    if (e instanceof Refused || e instanceof Forbidden) return { kind: "ask", words: escapeForChannel(e.message, source.app, 300) };
    throw e;
  }
  const rows = plan.metrics.map((m) => ({ key: m.metric, name: m.name, outcome: m.outcome, reason: m.reason, note: m.note, hasValues: confirmed.includes(m.metric) }));
  const summary = summariseChanges(words, rows, { language: l, channel: source.app, style: ctx.style, writable: rows.flatMap((r) => (r.name === null ? [] : [{ key: r.key, name: r.name }])), workspaceName: ctx.workspaceName });
  const change = rows.filter((r) => r.outcome === "change").map((r) => r.key);
  if (!change.length) {
    const why = [...new Set(rows.flatMap((r) => (r.outcome === "cannot" && r.reason ? [r.reason] : [])))].slice(0, 3).map((r) => escapeForChannel(r, source.app, 160));
    return { kind: "ask", words: [say(l, "Nothing would change.", "Es würde sich nichts ändern."), ...why].join(" ") };
  }
  const made = await env.create(actor, { app: source.app, conversationId: source.conversationId, sourceMessageId: source.messageId, kind: "change_metrics", args: { ...args, ...(confirmed.length ? { confirmed } : {}) }, before: { change }, values: 1 });
  if (!made.ok) return { kind: "ask", words: made.words };
  return { kind: "proposal", proposalId: made.id, summary, result: PROPOSAL_PREPARED };
}
