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
// Chat writes switch, the Model Key rules, member, not blocked, trial). Nothing a person types holds an id or a code: the "waiting"
// answer keeps the list as shown (chat-act-state.ts), and a number names the item of THAT list, so a list that shifted never hits the
// wrong item. A change then shows what it will do (an approval: Metric, period, value, sender, reasons) and waits for a plain "yes",
// which confirms only this person's latest waiting change in this chat app, and only while what would be shown now hashes the same
// as what was shown; otherwise it is shown again. Any other message cancels it. The item must still be on the person's list when
// the yes comes. The words a person types are cleaned and cut; the answer names the item it acted on. Only words of
// the person's own list and links leave here.
import { Forbidden, Refused, type Actor } from "./actor";
import { actionsAskedByMe } from "./actions-overview";
import { cancelChange, keepChange, keepList, pendingChange, shownHash, shownList, useChange, type PendingChange } from "./chat-act-state";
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
export async function waitingAnswer(actor: Actor, app: ActingChat, language: Language): Promise<CaptureReply[]> {
  const [{ items, total }, site] = await Promise.all([waitingItems(actor), siteOf()]);
  if (!items.length) return plain(say(language, `Nothing is waiting for you.\n${site}/schedule`, `Auf dich wartet nichts.\n${site}/schedule`));
  // The numbers stay what was shown here: a later "approve 1" reads this list, not the list as it is then.
  // A list that was not stored is never sent: "approve 1" would read an older list and act on another item.
  const stored = await keepList(actor, app, items.map(({ n, kind, actionId }) => ({ n, kind, actionId }))).then(() => true, () => false);
  if (!stored) return plain(say(language, "I could not prepare your list just now. Nothing was changed; please try again.", "Ich konnte deine Liste gerade nicht vorbereiten. Es wurde nichts geändert; versuch es bitte noch einmal."));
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

/** What an Approver is shown of an approval, for the confirm and for its hash. Null where the value cannot be shown (then nothing is approved or sent back in chat). Read through `approvalToConfirm`, which shows only what the Approver may see. */
async function shownApproval(actor: Actor, actionId: number, language: Language): Promise<{ parts: string[]; text: string; sender: string } | null> {
  const a = await approvalToConfirm(actor, actionId).catch(() => null);
  if (!a) return null;
  const text = say(language,
    `${short(a.metric)}, ${short(a.period)}: ${short(a.value)}\nSent by: ${short(a.submittedBy)}${a.reason ? `\nWhy it is held: ${short(a.reason)}` : ""}`,
    `${short(a.metric)}, ${short(a.period)}: ${short(a.value)}\nGesendet von: ${short(a.submittedBy)}${a.reason ? `\nWarum es wartet: ${short(a.reason)}` : ""}`);
  return { parts: [a.metric, a.period, a.value, a.submittedBy, a.reason ?? ""], text, sender: short(a.submittedBy) };
}

/** Cancels this person's waiting change unless the message is a plain yes (called for every message of a linked person; never fails the message). */
export async function cancelWaitingChange(actor: Actor, app: ActingChat, text: string): Promise<void> {
  if (readActCommand(text)?.verb === "yes") return;
  // Twice at most; if the cancel still fails the message goes on, but the change cannot be confirmed: a yes must also mark it used, which
  // needs the same database, and a yes after the 10 minutes finds nothing (fail closed).
  await cancelChange(actor, app).catch(() => cancelChange(actor, app)).catch(() => undefined);
}

/** Cancels the waiting change of a person in every Workspace they are in, for a message that arrives at an adapter (before away, forget, Workspace choice, stop,
 * quoted reply or turn limit can answer it). Never throws; a plain yes cancels nothing. */
export async function cancelWaitingAmong(actors: readonly Actor[], app: ActingChat, text: string): Promise<void> {
  await Promise.all(actors.map((a) => cancelWaitingChange(a, app, text)));
}

/** What a person may do from chat to an item of their list, read from their words; the changes go through the core as the person. Returns null where the words are no such command. */
export async function actOnWaiting(actor: Actor, app: ActingChat, text: string, said: Language): Promise<CaptureReply[] | null> {
  const cmd = readActCommand(text);
  if (!cmd) return null;
  // The command word itself says German ("genehmigen 1", "ja"); a yes answers in the language the change was shown in.
  let language: Language = /^\s*(?:ja|genehmigen|freigeben|erledigt|schlie(?:ß|ss)en|zur(?:ü|ue)ck\w*|antworte\w*)\b/i.test(text) ? "de" : said;
  const site = await siteOf();
  const inZiffr = say(language, `Do it in Ziffr: ${site}/schedule`, `Mach es in Ziffr: ${site}/schedule`);
  // The same gate as every change from chat: where it is off, a person is told, never silently ignored.
  const refusal = await chatProposalRefusal(actor).catch(() => "Ask Ziffr is switched off.");
  if (refusal) return plain(say(language, `${refusal} ${inZiffr}`, `Das geht im Chat gerade nicht. ${inZiffr}`));
  const { items } = await waitingItems(actor);
  const source = { type: app } as const;
  const wrong = (en: string, de: string) => plain(say(language, en, de));
  const notThere = () => wrong("That is not on your list any more. Send \"waiting\" for the list as it is now.", "Das steht nicht mehr auf deiner Liste. Schick \"waiting\" für die aktuelle Liste.");
  const openZiffr = (verb: string) => wrong(`I cannot show this value here, so I will not ${verb} it from chat. Open it in Ziffr: ${site}/schedule`, `Ich kann diesen Wert hier nicht zeigen und ${verb === "approve" ? "genehmige" : "gebe"} ihn deshalb nicht im Chat${verb === "approve" ? "" : " zurück"}. Öffne ihn in Ziffr: ${site}/schedule`);
  const run = async (item: WaitingItem, work: () => Promise<unknown>, doneEn: string, doneDe: string): Promise<CaptureReply[]> => {
    try { await work(); } catch (e) { return plain(refusalWords(e, language)); }
    const left = (await waitingItems(actor).catch(() => ({ total: 0 }))).total;
    return plain(`${say(language, doneEn, doneDe)}: ${item.words}\n${left ? say(language, `${left} still waiting. Send "waiting" for the list.`, `${left} warten noch. Schick "waiting" für die Liste.`) : say(language, "Nothing else is waiting for you.", "Sonst wartet nichts auf dich.")}`);
  };
  const yesOrNot = (en: string, de: string) => say(language, `Reply "yes" ${en}, or anything else to cancel.`, `Antworte mit "ja" ${de}, oder mit etwas anderem, um abzubrechen.`);

  /** What a change shows before it is done, and the hash of exactly that; null where an approval's value cannot be shown. */
  const preview = async (item: WaitingItem, change: PendingChange): Promise<{ text: string; hash: string } | null> => {
    const { verb, body } = change;
    if (verb === "approve" || verb === "send_back") {
      const a = await shownApproval(actor, item.actionId, language);
      if (!a) return null;
      const hash = shownHash([item.actionId, verb, body, ...a.parts]);
      if (verb === "approve") return { hash, text: `${say(language, "Approve this value?", "Diesen Wert genehmigen?")}\n${a.text}\n${yesOrNot("to approve", "um zu genehmigen")}` };
      return { hash, text: `${say(language, "Send this value back", "Diesen Wert zurückgeben")} (${a.sender}) ${say(language, "with", "mit")}: ${body}\n${a.text}\n${yesOrNot(`to send it back to ${a.sender}`, `um ihn an ${a.sender} zurückzugeben`)}` };
    }
    const hash = shownHash([item.actionId, verb, body, item.words]);
    if (verb === "reply") return { hash, text: `${say(language, "Reply to", "Antworten auf")} "${item.words}" ${say(language, "with", "mit")}: ${body}\n${yesOrNot("to send it", "um es zu senden")}` };
    if (verb === "done") return { hash, text: `${say(language, "Mark this task done?", "Diese Aufgabe als erledigt markieren?")} ${item.words}\n${yesOrNot("to mark it done", "um sie zu erledigen")}` };
    return { hash, text: `${say(language, "Close this? You can open it again in Ziffr.", "Das schließen? In Ziffr kannst du es wieder öffnen.")} ${item.words}\n${yesOrNot("to close it", "um es zu schließen")}` };
  };

  if (cmd.verb === "yes") {
    const waiting = await pendingChange(actor, app);
    if (!waiting) return wrong("There is nothing to confirm. Send \"waiting\" for the list.", "Es gibt nichts zu bestätigen. Schick \"waiting\" für die Liste.");
    const { change } = waiting;
    language = change.language;
    // "yes send back" confirms only a send back: a yes that names another change cancels this one and does nothing.
    if (cmd.confirms && cmd.confirms !== change.verb) {
      await cancelChange(actor, app);
      return wrong("That yes names another change than the one waiting, so I did nothing. Ask again if you still want it.", "Dieses Ja nennt eine andere Änderung als die wartende, deshalb habe ich nichts getan. Frag noch einmal, wenn du sie noch willst.");
    }
    const item = items.find((i) => i.actionId === change.actionId);
    if (!item) { await cancelChange(actor, app); return notThere(); }
    const now = await preview(item, change);
    if (!now) { await cancelChange(actor, app); return openZiffr(change.verb === "approve" ? "approve" : "send"); }
    if (now.hash !== waiting.hash) {
      // What would be shown now is not what was shown: nothing is done, it is shown again and the next yes is for this.
      if (!(await keepChange(actor, app, change, now.hash).then(() => true, () => false))) return wrong("I could not prepare that change just now. Nothing was changed; please try again.", "Ich konnte diese Änderung gerade nicht vorbereiten. Es wurde nichts geändert; versuch es bitte noch einmal.");
      return plain(`${say(language, "The value changed since I showed it. Here it is again:", "Der Wert hat sich geändert, seit ich ihn gezeigt habe. Hier ist er noch einmal:")}\n${now.text}`);
    }
    // Used once, in one statement: two yes at once act once.
    if (!(await useChange(waiting.id))) return wrong("There is nothing to confirm. Send \"waiting\" for the list.", "Es gibt nichts zu bestätigen. Schick \"waiting\" für die Liste.");
    switch (change.verb) {
      case "done": return run(item, () => markTaskDone(actor, change.actionId, source), "Marked done", "Als erledigt markiert");
      case "close": return run(item, () => setActionStatus(actor, change.actionId, "closed", source), "Closed", "Geschlossen");
      case "approve": return run(item, () => approveValue(actor, change.actionId, source, ""), "Approved", "Genehmigt");
      case "reply": return run(item, () => reply(actor, change.actionId, change.body, null, source, false), "Replied", "Geantwortet");
      default: return run(item, () => sendValueBack(actor, change.actionId, change.body, source), "Sent back", "Zurückgegeben");
    }
  }

  // A number names the item of the list this person was last shown in this chat app, not of the list as it is now.
  const shown = await shownList(actor, app);
  if (!shown) return wrong("Send \"waiting\" first, so I know which numbers you mean.", "Schick zuerst \"waiting\", damit ich weiß, welche Nummern du meinst.");
  const listed = shown.find((i) => i.n === cmd.n);
  const item = listed ? items.find((i) => i.actionId === listed.actionId) : undefined;
  if (!item) return wrong("That number is not on the list I showed you. Send \"waiting\" for the list as it is now.", "Diese Nummer steht nicht auf der Liste, die ich dir gezeigt habe. Schick \"waiting\" für die aktuelle Liste.");
  let change: PendingChange;
  if ("body" in cmd) {
    const body = plainWords(cmd.body).trim().slice(0, cmd.verb === "send_back" ? MAX_REASON : 1000);
    if (!body) return wrong("Add the words after the number.", "Schreib deine Worte hinter die Nummer.");
    if (cmd.verb === "reply" && item.kind === "approval") return wrong("An approval is decided with approve or send back.", "Eine Freigabe entscheidest du mit genehmigen oder zurückgeben.");
    if (cmd.verb === "send_back" && item.kind !== "approval") return wrong("Only an approval can be sent back.", "Nur eine Freigabe kannst du zurückgeben.");
    change = { actionId: item.actionId, verb: cmd.verb, body, language };
  } else {
    if (cmd.verb === "done" && item.kind !== "task") return wrong("Only a task can be marked done.", "Nur eine Aufgabe kannst du als erledigt markieren.");
    if (cmd.verb === "close" && item.kind !== "answered") return wrong("Only a question or task you asked, that was answered, can be closed.", "Nur eine beantwortete Frage oder Aufgabe von dir kannst du schließen.");
    if (cmd.verb === "approve" && item.kind !== "approval") return wrong("Only an approval can be approved.", "Nur eine Freigabe kannst du genehmigen.");
    change = { actionId: item.actionId, verb: cmd.verb, body: "", language };
  }
  const p = await preview(item, change);
  if (!p) { await cancelChange(actor, app); return openZiffr(change.verb === "approve" ? "approve" : "send"); }
  // Two requests at once can meet the one-open-confirm unique index: the loser (or any failure) shows nothing a yes could confirm.
  const kept = await keepChange(actor, app, change, p.hash).then(() => true, () => false);
  if (!kept) return wrong("I could not prepare that change just now. Nothing was changed; please try again.", "Ich konnte diese Änderung gerade nicht vorbereiten. Es wurde nichts geändert; versuch es bitte noch einmal.");
  return plain(p.text);
}
