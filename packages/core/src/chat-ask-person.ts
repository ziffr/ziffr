// Asking a person by typing in chat (spec 0123, "ask a person"; GLOSSARY: Question, Task, Ask Ziffr, Chat Connection, Actor):
// "ask Anna why cost went up in November", "give Anna a task to add a note to Revenue by Friday", "frag Anna zu Kosten". Slack, Teams,
// Telegram and WhatsApp share this one path. Rules read the words (chat-ask-person-read.ts), no model is needed. Nothing is sent from the
// request itself: the person is shown who gets what, and only "yes send <code>" (a number made from the draft's own id) sends it, once,
// within ten minutes, through the core's `ask` as the linked person, so the core decides who may ask whom, who sees the Metric and the daily limits.
// Visibility (AGENTS.md rules 2 to 4): a person is found only among those `peopleFor` shows the asker, a Metric only among those the asker
// sees (`visibleFigures`) and, for a choice, that the asked person sees too; a Guest asks nobody; the words are cleaned, cut and made unclickable
// and the draft is sealed with the Workspace Key. A code is read only against the asker's own open draft, so another person's code finds nothing.
// Chat writes: this sends a message to a colleague and records no value, so a Workspace that switched Chat writes off (a Model Key row with
// the switch off) refuses it; one that has no Model Key is not refused, because the rules need none. Member, not blocked and trial are checked
// again on the yes.
import { randomUUID } from "node:crypto";
import { Forbidden, Refused, type Actor } from "./actor";
import { peopleFor, visibleMetricIds } from "./access";
import { contextOf } from "./capture";
import type { CaptureReply } from "./capture-chat";
import { figuresMentioned, periodsNamed } from "./capture-reading";
import { ASK_PERSON_CHARS, confirmCode, dueOf, asksSomething, namesAtStart, selfWords, readAskPersonCommand, type AskPersonCommand } from "./chat-ask-person-read";
import { escapeForChannel } from "./chat-proposal-summary";
import { visibleFigures } from "./chat-answers";
import { db } from "./db";
import { isMemberOf } from "./page-data";
import { keyWords } from "./plain-words";
import { ask } from "./questions";
import { yearStartFor } from "./fiscal-year";
import { periodLabel } from "./periods";
import { trialEnded } from "./trials";
import { personBlockedIn } from "./user-block";
import { workspaceCipher } from "./workspace-keys";
import { wordedPeriod } from "./worded-period";
import { getMetrics } from "./workspace-data";

type Language = "en" | "de";
/** The chat apps that can ask a person: the name the Question or Task carries as its source. */
export type AskChatApp = "slack" | "teams" | "telegram" | "whatsapp";

const say = (language: Language, en: string, de: string) => (language === "de" ? de : en);
const plain = (text: string): CaptureReply[] => [{ text, buttons: [] }];
const MINUTES = 10;
/** The most choices a numbered list shows. */
const MOST_CHOICES = 6;
/** The most words of a Question or Task, as everywhere else. */
const MAX_WORDS = 2000;
/** The most drafts one person makes in an hour: a guard against a loop, far above what a person types. */
const MOST_DRAFTS_PER_HOUR = 20;
const TABLE = "chat_ask_drafts";

/** What is known of a request: the pieces still missing are the person (a choice among `people`) or the Metric (a choice among `metrics`). */
type Partial = {
  kind: "question" | "task";
  /** The words to send, already cleaned, without the due day. */
  text: string;
  due: string | null;
  /** The period named in the words (first day), else null. */
  period: string | null;
  assigneeId: string | null;
  metricId: number | null;
  choice: { of: "person" | "metric"; ids: (string | number)[] } | null;
};

const now = () => new Date();

async function sealArgs(workspaceId: string, id: string, value: unknown): Promise<string> {
  return (await workspaceCipher(workspaceId)).seal({ table: TABLE, column: "args", row: id }, JSON.stringify(value));
}
async function openArgs<T>(workspaceId: string, id: string, sealed: string): Promise<T | null> {
  const text = (await workspaceCipher(workspaceId)).open({ table: TABLE, column: "args", row: id }, sealed);
  if (text === null) return null;
  try { return JSON.parse(text) as T; } catch { return null; }
}

/** Plain words for why this person may not ask in chat now, or null. Member, not blocked, trial, and the Workspace's Chat writes switch where a Model Key row exists. */
export async function askInChatRefusal(actor: Actor): Promise<string | null> {
  if (actor.role === "guest") return "A Guest cannot ask people. Ask in Ziffr, or ask an Admin.";
  if (!(await isMemberOf(actor.personId, actor.workspaceId))) return "You are not a member of this Workspace.";
  if (await personBlockedIn(actor.personId, actor.workspaceId)) return "You can't do that in this Workspace right now.";
  if (await trialEnded(actor.workspaceId)) return "This Workspace's trial has ended, so nothing can be sent.";
  const { data, error } = await db().from("workspace_model_keys").select("chat_writes").eq("workspace_id", actor.workspaceId).maybeSingle();
  if (error) return "Asking in chat is not available right now.";
  if (data && data.chat_writes !== true) return "Asking people in chat is switched off for this Workspace.";
  return null;
}

/** Ends the person's waiting draft (if any) and stores a new one; the code is made from its id for a draft to confirm. */
async function storeDraft(actor: Actor, app: AskChatApp, stage: "pick" | "confirm", args: unknown, askedId: string | null = null): Promise<{ id: string; code: number | null } | "again" | null> {
  const since = new Date(now().getTime() - 3_600_000).toISOString();
  const { count } = await db().from(TABLE).select("id", { count: "exact", head: true }).eq("person_id", actor.personId).gte("created_at", since);
  if ((count ?? 0) >= MOST_DRAFTS_PER_HOUR) return null;
  const id = randomUUID();
  await db().from(TABLE).update({ state: "ended" }).eq("person_id", actor.personId).eq("state", "open");
  const code = stage === "confirm" ? confirmCode(id) : null;
  const { error } = await db().from(TABLE).insert({ id, workspace_id: actor.workspaceId, person_id: actor.personId, asked_id: askedId, app, stage, code, args: await sealArgs(actor.workspaceId, id, args) });
  // The unique open draft per person: two requests at once lose to one another, so the second is told to try again.
  if (error) return "again";
  return { id, code };
}

type Row = { id: string; stage: "pick" | "confirm"; code: number | null; args: string; app: string };
/** The person's open, unexpired draft in this Workspace, or null. */
async function openDraft(actor: Actor): Promise<Row | null> {
  const { data } = await db().from(TABLE).select("id, stage, code, args, app").eq("workspace_id", actor.workspaceId).eq("person_id", actor.personId).eq("state", "open").gt("expires_at", now().toISOString()).maybeSingle();
  return (data as Row | null) ?? null;
}

type Ready = { kind: "question" | "task"; text: string; due: string | null; period: string; periodWords: string; assigneeId: string; assigneeName: string; metricId: number; metricName: string };

const shown = (app: AskChatApp, s: string, max = 80) => escapeForChannel(s, app, max);
const capital = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** The sentence a Question gets from "ask Anna about Cost": a plain one the asked person can answer. */
const aboutQuestion = (language: Language, what: string): string => say(language, `Can you tell me about ${what}?`, `Kannst du mir etwas zu ${what} sagen?`);

/** What a typed request names, read against what the asker may see; the reply asks one short question where something is missing or ambiguous. */
async function settle(actor: Actor, app: AskChatApp, language: Language, p: Partial): Promise<CaptureReply[]> {
  const { metrics } = await visibleFigures(actor);
  const people = await asked(actor);
  if (p.assigneeId === null || p.metricId === null) {
    if (p.assigneeId === null) return plain(say(language, "Whom do you want to ask?", "Wen möchtest du fragen?"));
    // The Metric: named in the words, else a choice among the Metrics both people see.
    const theirs = await visibleMetricIds(actor.workspaceId, p.assigneeId, await getMetrics(actor.workspaceId));
    const both = metrics.filter((m) => theirs.has(m.id));
    const name = people.find((x) => x.id === p.assigneeId)?.name ?? "";
    if (!both.length) return plain(say(language, `${shown(app, name)} cannot see any Metric you can see, so there is nothing to ask about. Share one with them first.`, `${shown(app, name)} sieht keine Kennzahl, die du siehst, also gibt es nichts zu fragen. Teile zuerst eine mit der Person.`));
    const list = both.slice(0, MOST_CHOICES);
    const stored = await storeDraft(actor, app, "pick", { ...p, choice: { of: "metric", ids: list.map((m) => m.id) } }, p.assigneeId);
    if (stored === "again") return plain(tryAgain(language));
    if (!stored) return plain(tooMany(language));
    const lines = list.map((m, i) => `${i + 1}. ${shown(app, m.name)}`);
    return plain([say(language, "Which Metric is it about?", "Um welche Kennzahl geht es?"), ...lines, ...(both.length > list.length ? [say(language, `and ${both.length - list.length} more: name the one you mean in your request`, `und ${both.length - list.length} weitere: nenne die gemeinte in deiner Anfrage`)] : []), say(language, `Answer "pick 2".`, `Antworte "wähle 2".`)].join("\n"));
  }
  const metric = metrics.find((m) => m.id === p.metricId);
  const person = people.find((x) => x.id === p.assigneeId);
  if (!metric || !person) return plain(say(language, "I can't find that. Ask me again.", "Das finde ich nicht. Frag mich bitte noch einmal."));
  let period = p.period;
  if (!period) {
    const worded = await wordedPeriod(actor.workspaceId, metric, p.kind === "task" ? "current" : "last", true);
    if (!worded.ok) return plain(worded.detail);
    period = worded.period;
  }
  const periodWords = periodLabel(period, metric.period, await yearStartFor(actor.workspaceId, metric.period));
  const ready: Ready = { kind: p.kind, text: p.text, due: p.due, period, periodWords, assigneeId: person.id, assigneeName: person.name, metricId: metric.id, metricName: metric.name };
  const stored = await storeDraft(actor, app, "confirm", ready, person.id);
  if (stored === "again") return plain(tryAgain(language));
  if (!stored || stored.code === null) return plain(tooMany(language));
  const what = p.kind === "task" ? say(language, "Task", "Aufgabe") : say(language, "Question", "Frage");
  return plain([
    say(language, `I will send this ${what} to ${shown(app, person.name)}:`, `Ich schicke ${shown(app, person.name)} diese ${what}:`),
    `${say(language, "About", "Zu")}: ${shown(app, metric.name)}, ${shown(app, periodWords)}`,
    ...(p.due ? [`${say(language, "Due", "Fällig")}: ${p.due}`] : []),
    `"${shown(app, p.text, 400)}"`,
    say(language, `To send it, answer "yes send ${stored.code}" within ${MINUTES} minutes.`, `Zum Senden antworte "ja senden ${stored.code}" innerhalb von ${MINUTES} Minuten.`),
  ].join("\n"));
}

const tryAgain = (language: Language): string => say(language, "That crossed another request. Please try again.", "Das hat sich mit einer anderen Anfrage überschnitten. Bitte versuche es noch einmal.");
const tooMany = (language: Language): string => say(language, "You have prepared many requests in the last hour. Try again later.", "Du hast in der letzten Stunde viele Anfragen vorbereitet. Versuche es später noch einmal.");

/** The people the asker may ask: those they may see, themself included, not a Contact (who only submits values). */
async function asked(actor: Actor) {
  return (await peopleFor(actor)).filter((p) => !p.contact);
}

/** A typed request, read: the people and Metrics are looked up for the asker and the reply is a choice, a refusal or the summary to confirm. Null where the words only look like a request (no such person for a Question): the caller goes on. */
async function begin(actor: Actor, app: AskChatApp, language: Language, c: Extract<AskPersonCommand, { op: "ask" }>): Promise<CaptureReply[] | null> {
  const people = await asked(actor);
  let named = namesAtStart(c.lead, people);
  // "give me a task", "ask me why ...", "frag mich ...": oneself, where no name opens the words.
  if (!named.found.length) {
    const self = people.filter((p) => p.id === actor.personId);
    const rest = selfWords(c.lead);
    if (rest !== null && self.length && (c.kind === "task" || asksSomething(rest))) named = { found: self, rest, whole: true };
  }
  if (!named.found.length) {
    // "ask how revenue is" is for the model; "give Anna a task" with an unknown Anna is an answer of its own.
    if (c.kind === "question") return null;
    return plain(say(language, "I can't find that person. Name someone from your Workspace.", "Diese Person finde ich nicht. Nenne jemanden aus deinem Workspace."));
  }
  // Only now, with a person named, is a refusal in order: "ask how revenue went" names nobody and goes on to the model as before.
  const off = await askInChatRefusal(actor);
  if (off) return plain(off);
  const body = c.kind === "task" ? c.body ?? "" : named.rest;
  if (!body) return plain(say(language, "What should I send? Add your words after the name.", "Was soll ich schicken? Schreibe deine Worte hinter den Namen."));
  const [{ figures, metrics }, context] = await Promise.all([visibleFigures(actor), contextOf(actor.workspaceId)]);
  const { text: undated, due } = c.kind === "task" ? dueOf(body, context.today) : { text: body, due: null };
  const mentioned = figuresMentioned(undated, figures);
  let text = keyWords(undated).replace(/\s+/g, " ").trim();
  if (c.kind === "question") {
    const about = /^(?:about|zu|zum|zur|wegen|über)\s+(.+)$/i.exec(text);
    text = about ? aboutQuestion(language, about[1].replace(/[?.!\s]+$/, "")) : (/[?]$/.test(text) ? capital(text) : `${capital(text)}?`);
  } else {
    text = capital(text);
  }
  if (!text) return plain(say(language, "What should I send? Add your words after the name.", "Was soll ich schicken? Schreibe deine Worte hinter den Namen."));
  if (text.length > MAX_WORDS) return plain(say(language, `Keep it to ${MAX_WORDS} characters.`, `Fasse dich auf ${MAX_WORDS} Zeichen.`));
  const only = mentioned.length === 1 ? metrics.find((m) => m.id === (mentioned[0] as { id: number }).id) : undefined;
  const periods = only ? periodsNamed([undated], only.period, context) : [];
  const partial: Partial = { kind: c.kind, text, due, period: periods.length === 1 ? periods[0] : null, assigneeId: named.found.length === 1 ? named.found[0].id : null, metricId: only?.id ?? null, choice: null };
  if (periods.length > 1) return plain(say(language, "That names several periods. Ask about one.", "Das nennt mehrere Zeiträume. Frag nach einem."));
  if (named.found.length > 1) {
    const list = named.found.slice(0, MOST_CHOICES);
    const stored = await storeDraft(actor, app, "pick", { ...partial, metricId: only?.id ?? null, choice: { of: "person", ids: list.map((p) => p.id) } });
    if (stored === "again") return plain(tryAgain(language));
    if (!stored) return plain(tooMany(language));
    return plain([say(language, `Which ${shown(app, named.whole ? named.found[0].name : named.found[0].name.split(/\s+/)[0])} do you mean?`, `Welche Person meinst du?`), ...list.map((p, i) => `${i + 1}. ${shown(app, p.name)}`), say(language, `Answer "pick 2".`, `Antworte "wähle 2".`)].join("\n"));
  }
  if (mentioned.length > 1) {
    const list = mentioned.slice(0, MOST_CHOICES);
    const stored = await storeDraft(actor, app, "pick", { ...partial, choice: { of: "metric", ids: list.map((m) => (m as { id: number }).id) } }, partial.assigneeId);
    if (stored === "again") return plain(tryAgain(language));
    if (!stored) return plain(tooMany(language));
    return plain([say(language, "That names several Metrics. Which one?", "Das nennt mehrere Kennzahlen. Welche?"), ...list.map((m, i) => `${i + 1}. ${shown(app, m.name)}`), say(language, `Answer "pick 2".`, `Antworte "wähle 2".`)].join("\n"));
  }
  return settle(actor, app, language, partial);
}

/** A number picked from the waiting choice: fills the missing piece and goes on (to the next choice or the summary). */
async function pick(actor: Actor, app: AskChatApp, language: Language, n: number): Promise<CaptureReply[] | null> {
  const row = await openDraft(actor);
  if (!row || row.stage !== "pick" || row.app !== app) return null;
  const off = await askInChatRefusal(actor);
  if (off) return plain(off);
  const p = await openArgs<Partial>(actor.workspaceId, row.id, row.args);
  if (!p?.choice || !Array.isArray(p.choice.ids)) return plain(say(language, "That took too long. Ask me again.", "Das hat zu lange gedauert. Frag mich bitte noch einmal."));
  const chosen = p.choice.ids[n - 1];
  if (!Number.isInteger(n) || chosen === undefined) return plain(say(language, `Pick a number from 1 to ${p.choice.ids.length}.`, `Wähle eine Zahl von 1 bis ${p.choice.ids.length}.`));
  // The draft is used once: a second pick finds nothing.
  const { data: used } = await db().from(TABLE).update({ state: "ended" }).eq("id", row.id).eq("state", "open").select("id");
  if (!used?.length) return plain(say(language, "That was already used. Ask me again.", "Das wurde schon verwendet. Frag mich bitte noch einmal."));
  const next: Partial = { ...p, choice: null };
  if (p.choice.of === "person") next.assigneeId = String(chosen);
  else next.metricId = Number(chosen);
  return settle(actor, app, language, next);
}

/** "yes send <code>": sends the Question or Task of the person's own waiting draft, once, through `ask`; the words say what happened. */
async function confirm(actor: Actor, app: AskChatApp, language: Language, code: number): Promise<CaptureReply[]> {
  const none = plain(say(language, "I can't find that. Ask me again.", "Das finde ich nicht. Frag mich bitte noch einmal."));
  const row = await openDraft(actor);
  if (!row || row.stage !== "confirm" || row.code !== code || row.app !== app) return none;
  const off = await askInChatRefusal(actor);
  if (off) return plain(off);
  // Claimed once: a second yes (or a retry of the message) finds it sent and does nothing.
  const { data: claimed } = await db().from(TABLE).update({ state: "sent" }).eq("id", row.id).eq("state", "open").gt("expires_at", now().toISOString()).select("id");
  if (!claimed?.length) return plain(say(language, "That was already sent.", "Das wurde schon gesendet."));
  const r = await openArgs<Ready>(actor.workspaceId, row.id, row.args);
  if (!r || (r.kind !== "question" && r.kind !== "task")) return none;
  try {
    await ask(actor, { metricId: r.metricId, period: r.period, assigneeId: r.assigneeId, kind: r.kind, text: r.text, due: r.due }, { source: { type: app } });
  } catch (error) {
    return plain(refusalWords(error, language));
  }
  return plain(say(language, `Sent to ${shown(app, r.assigneeName)}.`, `An ${shown(app, r.assigneeName)} gesendet.`));
}

/** What a refused ask says: the core's own words where it chose them for the asker (Refused, a plain Error of `ask`), a fixed sentence otherwise. */
function refusalWords(error: unknown, language: Language): string {
  if (error instanceof Forbidden) return say(language, "I can't send that. You may not ask this person about this Metric.", "Das kann ich nicht senden. Du darfst diese Person dazu nicht fragen.");
  if (error instanceof Refused) return error.message;
  if (error instanceof Error && /^(Pick a due date|Write the question first|This period has not begun yet|A value can be given at most)/.test(error.message)) return error.message;
  console.error("Asking a person from chat:", error);
  return say(language, "That did not work. Nothing was sent. Try again in Ziffr.", "Das hat nicht geklappt. Es wurde nichts gesendet. Versuche es in Ziffr noch einmal.");
}

/** What the person typed, when it asks a person ("ask Anna ...", "give Anna a task ...", "yes send 48213", "pick 2"); null where the words are something else, so the caller goes on. */
export async function askPersonInChat(actor: Actor, app: AskChatApp, text: string, language: Language): Promise<CaptureReply[] | null> {
  const c = readAskPersonCommand(text.slice(0, ASK_PERSON_CHARS * 2));
  if (!c) return null;
  // A "yes send" or "pick" with nothing waiting is not for here (a pick may be a Metric's own words in another rule).
  if (c.op === "pick") return pick(actor, app, language, c.n);
  if (c.op === "confirm") return confirm(actor, app, language, c.code);
  return begin(actor, app, language, c);
}
