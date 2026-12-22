// What is waiting for a person, in chat, and acting on it there (spec 0119 step 2; GLOSSARY: Ask Ziffr, Chat Connection,
// Task, Question, Approval, Approver, Thread). "What is waiting for me" lists exactly what only this person can do now:
// the Approvals, Tasks and Questions of their Schedule, and the Questions and Tasks they asked that have been answered
// (to reply to or close). The list is numbered; "done 2", "reply 1 <words>", "approve 3", "send back 3 <what to check>"
// and "close 4" act on a number. No model is used and no table is added: the list is read again each time.
// Security (AGENTS.md rules 2 to 4): every item comes out of `schedule` and `actionsAskedByMe`, which already hold back
// what the person may not see, and an item about a Metric is kept only when `visibleFigures` shows that Metric. The chat
// identity is the linked person's own Actor; every change goes through the core functions of the web (`markTaskDone`,
// `reply`, `setActionStatus`, `approveValue`, `sendValueBack`), which check who may (the assignee, the asker, the Approver,
// never one's own value). A change from chat is allowed only where `chatProposalRefusal` allows a chat to change things (the
// Chat writes switch, the Model Key rules, member, not blocked, trial). A number is read against the list as it is NOW, and
// a confirm ("yes done 4711") carries the Action id and is read against the list as it is now too, so a stale or foreign id
// is refused. The words a person types are cleaned and cut; the answer names the item it acted on. Only words of
// the person's own list and links leave here.
import { createHash } from "node:crypto";
import { Forbidden, Refused, type Actor } from "./actor";
import { actionsAskedByMe } from "./actions-overview";
import { siteOf, visibleFigures } from "./chat-answers";
import { chatProposalRefusal } from "./chat-proposals";
import { readActCommand } from "./chat-router";
import type { CaptureReply } from "./capture-chat";
import { MAX_REASON, plainWords } from "./plain-words";
import { markTaskDone, reply, setActionStatus } from "./questions";
import { entryTitle, schedule, type Schedule, type ScheduleEntry } from "./schedule";
import { approvalToConfirm } from "./home-waiting";
import { approveValue, sendValueBack } from "./workflows";

type Language = "en" | "de";
/** The chat apps that may act (Telegram, Slack, Teams, WhatsApp): the name each change carries as its source. */
export type ActingChat = "slack" | "teams" | "telegram" | "whatsapp";

const say = (language: Language, en: string, de: string) => (language === "de" ? de : en);
const plain = (text: string): CaptureReply[] => [{ text, buttons: [] }];
/** The most items a chat list shows (and the most a number may name). */
const MOST_ITEMS = 10;
const ITEM_CHARS = 140;

/** One waiting item: what kind it is, the Action behind it and its words. `answered` is a Question or Task the person asked and that was answered. */
export type WaitingItem = { n: number; kind: "approval" | "task" | "question" | "answered"; actionId: number; words: string };

const short = (s: string): string => {
  const t = plainWords(s).replace(/\s+/g, " ").trim();
  return t.length > ITEM_CHARS ? `${t.slice(0, ITEM_CHARS - 1)}…` : t;
};

/** What is waiting for the person, in a fixed order (late first, then by day, then undated, then the answered ones), at most ten, and how many there are in all. `known` is a Schedule the caller has read already. */
export async function waitingItems(actor: Actor, known?: Schedule): Promise<{ items: WaitingItem[]; total: number }> {
  const [s, { metrics }, asked] = await Promise.all([known ? Promise.resolve(known) : schedule(actor), visibleFigures(actor), actionsAskedByMe(actor)]);
  const ok = new Set(metrics.map((m) => m.id));
  const entries: ScheduleEntry[] = [...s.overdue, ...s.days.flatMap((d) => d.entries), ...s.undated]
    .filter((e) => e.actionId !== null && (e.kind === "approval" || e.kind === "task" || e.kind === "question") && (e.metric === null || ok.has(e.metric.id)));
  const seen = new Set<number>();
  const rows: Omit<WaitingItem, "n">[] = [];
  for (const e of entries) {
    if (seen.has(e.actionId!)) continue;
    seen.add(e.actionId!);
    rows.push({ kind: e.kind as "approval" | "task" | "question", actionId: e.actionId!, words: short(entryTitle(e)) });
  }
  for (const a of asked) {
    if (a.group !== "answered" || a.isApproval || seen.has(a.id) || (a.metricId !== null && !ok.has(a.metricId))) continue;
    seen.add(a.id);
    rows.push({ kind: "answered", actionId: a.id, words: short(`${a.question} (${a.metricName}, ${a.periodLabel})`) });
  }
  return { items: rows.slice(0, MOST_ITEMS).map((r, i) => ({ ...r, n: i + 1 })), total: rows.length };
}

/** The numbered list a person sees for "what is waiting for me", with what they may say next. */
export async function waitingAnswer(actor: Actor, language: Language): Promise<CaptureReply[]> {
  const [{ items, total }, site] = await Promise.all([waitingItems(actor), siteOf()]);
  if (!items.length) return plain(say(language, `Nothing is waiting for you.\n${site}/schedule`, `Auf dich wartet nichts.\n${site}/schedule`));
  const lines = items.map((i) => `${i.n}. ${i.kind === "answered" ? `${say(language, "Answered", "Beantwortet")}: ` : ""}${i.words}`);
  const kinds = new Set(items.map((i) => i.kind));
  const how: string[] = [];
  if (kinds.has("task")) how.push(say(language, "done 2", "erledigt 2"));
  if (kinds.has("question") || kinds.has("answered") || kinds.has("task")) how.push(say(language, "reply 1 <your words>", "antworten 1 <deine Worte>"));
  if (kinds.has("answered")) how.push(say(language, "close 3", "schließen 3"));
  if (kinds.has("approval")) how.push(say(language, "approve 4", "genehmigen 4"), say(language, "send back 4 <what to check>", "zurückgeben 4 <was zu prüfen ist>"));
  const more = total - items.length;
  return plain([
    say(language, `${total === 1 ? "1 thing is" : `${total} things are`} waiting for you:`, `${total === 1 ? "1 Sache wartet" : `${total} Sachen warten`} auf dich:`),
    ...lines,
    ...(more > 0 ? [say(language, `and ${more} more in Ziffr`, `und ${more} weitere in Ziffr`)] : []),
    ...(how.length ? [say(language, `You can say: ${how.map((h) => `"${h}"`).join(", ")}`, `Du kannst schreiben: ${how.map((h) => `"${h}"`).join(", ")}`)] : []),
    `${site}/schedule`,
  ].join("\n"));
}

/** The plain refusals the core's changes give (tasks, replies, closing, approving, sending back); a message not matching one is never sent on. */
const KNOWN_REFUSALS: RegExp[] = [
  /^That task is not open, or it is not yours\.$/,
  /^You have (?:asked|closed) \d+ questions and tasks today(?: this way)?; try again tomorrow\.$/,
  /^An Approval is closed by deciding it: approve it or send it back\.$/,
  /^A checklist task is closed by its Assignee ticking it off\.$/,
  /^Only the people on this thread can reply\.$/,
];

/** A refusal of the core in plain words; anything unexpected becomes one fixed sentence (nothing of the fault leaves). */
function refusalWords(e: unknown, language: Language): string {
  if (e instanceof Forbidden && e.message === "Forbidden") return say(language, "That is not yours to change, or it is done.", "Das darfst du nicht ändern, oder es ist schon erledigt.");
  // Only messages the core is known to give for these changes are passed on; anything else is the generic sentence below.
  if ((e instanceof Refused || (e instanceof Error && e.constructor === Error)) && KNOWN_REFUSALS.some((k) => k.test(e.message))) return e.message;
  return say(language, "That did not work. Nothing was changed; check it in Ziffr.", "Das hat nicht geklappt. Es wurde nichts geändert; prüfe es in Ziffr.");
}

/** What an Approver is shown of an approval and the short code that binds a yes to exactly that: the code is a hash of the shown Metric, period, value, sender and reasons, so a value that changed meanwhile no longer matches. Null where the value cannot be shown (then nothing is approved or sent back in chat). Read through `approvalToConfirm`, which shows only what the Approver may see. */
async function shownApproval(actor: Actor, actionId: number, language: Language): Promise<{ code: string; text: string } | null> {
  const a = await approvalToConfirm(actor, actionId).catch(() => null);
  if (!a) return null;
  const code = createHash("sha256").update(JSON.stringify([actionId, a.metric, a.period, a.value, a.submittedBy, a.reason])).digest("hex").slice(0, 6);
  const text = say(language,
    `${short(a.metric)}, ${short(a.period)}: ${short(a.value)}\nSent by: ${short(a.submittedBy)}${a.reason ? `\nWhy it is held: ${short(a.reason)}` : ""}`,
    `${short(a.metric)}, ${short(a.period)}: ${short(a.value)}\nGesendet von: ${short(a.submittedBy)}${a.reason ? `\nWarum es wartet: ${short(a.reason)}` : ""}`);
  return { code, text };
}

/** What a person may do from chat to an item of their list, read from their words; the changes go through the core as the person. Returns null where the words are no such command. */
export async function actOnWaiting(actor: Actor, app: ActingChat, text: string, language: Language): Promise<CaptureReply[] | null> {
  const cmd = readActCommand(text);
  if (!cmd) return null;
  const site = await siteOf();
  const inZiffr = say(language, `Do it in Ziffr: ${site}/schedule`, `Mach es in Ziffr: ${site}/schedule`);
  // The same gate as every change from chat: where it is off, a person is told, never silently ignored.
  const refusal = await chatProposalRefusal(actor).catch(() => "Ask Ziffr is switched off.");
  if (refusal) return plain(say(language, `${refusal} ${inZiffr}`, `Das geht im Chat gerade nicht. ${inZiffr}`));
  const { items } = await waitingItems(actor);
  const item = "id" in cmd ? items.find((i) => i.actionId === cmd.id) : items.find((i) => i.n === cmd.n);
  if (!item) return plain(say(language, "That is not on your list any more. Send \"waiting\" for the list as it is now.", "Das steht nicht mehr auf deiner Liste. Schick \"waiting\" für die aktuelle Liste."));
  const source = { type: app } as const;
  const wrong = (en: string, de: string) => plain(say(language, en, de));
  const run = async (work: () => Promise<unknown>, doneEn: string, doneDe: string): Promise<CaptureReply[]> => {
    try { await work(); } catch (e) { return plain(refusalWords(e, language)); }
    const left = (await waitingItems(actor).catch(() => ({ total: 0 }))).total;
    return plain(`${say(language, doneEn, doneDe)}: ${item.words}\n${left ? say(language, `${left} still waiting. Send "waiting" for the list.`, `${left} warten noch. Schick "waiting" für die Liste.`) : say(language, "Nothing else is waiting for you.", "Sonst wartet nichts auf dich.")}`);
  };
  const confirm = (verb: "done" | "close", en: string, de: string): CaptureReply[] =>
    plain(say(language, `${en}: ${item.words}\nSend "yes ${verb} ${item.actionId}" to do it.`, `${de}: ${item.words}\nSchick "ja ${verb} ${item.actionId}", um es zu tun.`));
  if ("body" in cmd) {
    const body = plainWords(cmd.body).trim().slice(0, cmd.verb === "send_back" ? MAX_REASON : 1000);
    if (!body) return wrong("Add the words after the number.", "Schreib deine Worte hinter die Nummer.");
    if (cmd.verb === "reply" && item.kind === "approval") return wrong("An approval is decided with approve or send back.", "Eine Freigabe entscheidest du mit genehmigen oder zurückgeben.");
    if (cmd.verb === "send_back" && item.kind !== "approval") return wrong("Only an approval can be sent back.", "Nur eine Freigabe kannst du zurückgeben.");
    // Words go only after a yes. The yes carries the Action id and the exact words (nothing is kept in between), and the act goes to
    // THAT Action: a number the list has shifted under is never re-read, and the item must still be on this person's list.
    // An approval's value is shown first and the yes carries its code (the first word of the yes words), so what is sent back is what was shown.
    let words = body;
    let shown: { code: string; text: string } | null = null;
    if (cmd.verb === "send_back") {
      shown = await shownApproval(actor, item.actionId, language);
      if (!shown) return plain(say(language, `I cannot show this value here, so I will not send it back from chat. Open it in Ziffr: ${site}/schedule`, `Ich kann diesen Wert hier nicht zeigen und gebe ihn deshalb nicht im Chat zurück. Öffne ihn in Ziffr: ${site}/schedule`));
      if (cmd.confirmed) {
        const [code, ...rest] = body.split(/\s+/);
        words = rest.join(" ").trim();
        if (code !== shown.code) return plain(say(language, `The value changed since you were shown it. Send "waiting" and look again.`, `Der Wert hat sich geändert, seit du ihn gesehen hast. Schick "waiting" und sieh noch einmal nach.`));
        if (!words) return wrong("Add the words after the number.", "Schreib deine Worte hinter die Nummer.");
      }
    }
    if (!cmd.confirmed) {
      const en = cmd.verb === "reply" ? "Reply to" : "Send back";
      const de = cmd.verb === "reply" ? "Antworten auf" : "Zurückgeben:";
      const verb = cmd.verb === "reply" ? "reply" : "send back";
      const code = shown ? `${shown.code} ` : "";
      const value = shown ? `${shown.text}\n` : "";
      return plain(say(language, `${en} "${item.words}" with: ${body}\n${value}Send "yes ${verb} ${item.actionId} ${code}${body}" to do it.`, `${de} "${item.words}" mit: ${body}\n${value}Schick "ja ${verb} ${item.actionId} ${code}${body}", um es zu tun.`));
    }
    if (cmd.verb === "reply") return run(() => reply(actor, item.actionId, body, null, source, false), "Replied", "Geantwortet");
    return run(() => sendValueBack(actor, item.actionId, words, source), "Sent back", "Zurückgegeben");
  }
  if (cmd.verb === "done") {
    if (item.kind !== "task") return wrong("Only a task can be marked done.", "Nur eine Aufgabe kannst du als erledigt markieren.");
    return cmd.confirmed ? run(() => markTaskDone(actor, item.actionId, source), "Marked done", "Als erledigt markiert") : confirm("done", "Mark this task done?", "Diese Aufgabe als erledigt markieren?");
  }
  if (cmd.verb === "close") {
    if (item.kind !== "answered") return wrong("Only a question or task you asked, that was answered, can be closed.", "Nur eine beantwortete Frage oder Aufgabe von dir kannst du schließen.");
    return cmd.confirmed ? run(() => setActionStatus(actor, item.actionId, "closed", source), "Closed", "Geschlossen") : confirm("close", "Close this? You can open it again in Ziffr.", "Das schließen? In Ziffr kannst du es wieder öffnen.");
  }
  if (item.kind !== "approval") return wrong("Only an approval can be approved.", "Nur eine Freigabe kannst du genehmigen.");
  // The value is shown first; the yes must carry the code of what was shown, or nothing is approved.
  const shown = await shownApproval(actor, item.actionId, language);
  if (!shown) return plain(say(language, `I cannot show this value here, so I will not approve it from chat. Open it in Ziffr: ${site}/schedule`, `Ich kann diesen Wert hier nicht zeigen und genehmige ihn deshalb nicht im Chat. Öffne ihn in Ziffr: ${site}/schedule`));
  if (!cmd.confirmed) {
    return plain(say(language, `Approve this value?\n${shown.text}\nSend "yes approve ${item.actionId} ${shown.code}" to do it.`, `Diesen Wert genehmigen?\n${shown.text}\nSchick "ja approve ${item.actionId} ${shown.code}", um es zu tun.`));
  }
  if (cmd.code !== shown.code) return plain(say(language, `The value changed since you were shown it, or the yes does not carry its code. Send "waiting" and look again.`, `Der Wert hat sich geändert, seit du ihn gesehen hast, oder dem Ja fehlt sein Code. Schick "waiting" und sieh noch einmal nach.`));
  return run(() => approveValue(actor, item.actionId, source, ""), "Approved", "Genehmigt");
}
