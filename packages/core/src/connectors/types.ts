// Connections (GLOSSARY: Connection): the plug-in point between Ziffr and outside systems, both ways.
// A connector says what it can do and how a Delivery looks there. Adding Teams, Jira or SMS means
// adding one module like these and registering it in ./index.ts. Pure: no server or React code.
import type { NumberStyle } from "../number-style";
import { otherStyleReading, readNumber } from "../numbers";
import type { Profile } from "../types";

/** The Connections Ziffr knows. */
export type ConnectorId = "slack" | "email" | "whatsapp" | "tickets" | "telegram" | "teams";
/** values: receives observations (a Source); reminders, actions: sends them; replies: answers come back; status: a task's state stays in step. */
export type Capability = "values" | "reminders" | "actions" | "replies" | "status";
/** What a Delivery is about. */
export type DeliveryKind = "question" | "task" | "reminder" | "reply" | "correction" | "decision" | "closed" | "done" | "prompt";
/** The kinds of message a Delivery Preference is set for. */
export type PreferenceKind = "question" | "task" | "reminder" | "update";

/** Everything a connector needs to word one Delivery. */
export type DeliveryEvent = {
  kind: DeliveryKind;
  action: { id: number; kind: "question" | "task"; question: string; metric: string; period: string; due: string | null; /** The key the Action was asked through (its name, from the "(via …)" kept with the question): a reminder says so too, as it holds none of the words. */ via?: string };
  sender: Profile;
  recipient: Profile;
  /** The new reply, decision or reminder text. */
  text?: string;
  correction?: string | null;
  link: string;
  ref: string;
  /** Whether a reply here comes back into Ziffr; when not, the message says to answer in Ziffr. Default yes. */
  repliesReturn?: boolean;
  /** The message is about an Approval: "decide" asks its Approver for the decision, "about" is anything else on it. */
  approval?: "decide" | "about";
};

/** A message as one Connector words it. */
export type Rendered = { subject: string; body: string };

/** A Prompt (GLOSSARY: Prompt): asking a submitter for a value. answerHere: a reply records the value. */
export type PromptEvent = { recipient: Profile; metric: string; question: string; period: string; answerHere: boolean; formLink: string };

/** A Connector: what it can do, and how a Delivery and a Prompt read there. */
export type Connector = {
  id: ConnectorId;
  label: string;
  blurb: string;
  capabilities: Capability[];
  /** Where this person is reached on that system. */
  address: (p: Profile) => string;
  render: (e: DeliveryEvent) => Rendered;
  /** How a Prompt reads there; only connectors that send reminders have one. */
  renderPrompt?: (e: PromptEvent) => Rendered;
  /** How someone answers there, shown under the message. */
  replyHint: string;
  /** The inbound Source this connector also is, if any. */
  sourceId?: "slack" | "mail" | "web_form" | "telegram" | "teams" | "whatsapp";
};

/** Each capability in words for the Connections page. */
export const CAPABILITY_LABEL: Record<Capability, string> = {
  values: "Receives values",
  reminders: "Sends reminders",
  actions: "Sends questions and tasks",
  replies: "Brings replies back",
  status: "Keeps task status in step",
};

/** Which Delivery Preference decides where each kind of Delivery goes. */
export const PREFERENCE_KIND: Record<DeliveryKind, PreferenceKind> = {
  question: "question", task: "task", reminder: "reminder",
  reply: "update", correction: "update", decision: "update", closed: "update", done: "update", prompt: "reminder",
};

/** "Correction: 1,234" on a line of its own proposes a new value, whatever the system. The number stands after the colon
 * or alone on the next line that has anything on it; without a colon ("correction 45") it stands on the same line. A
 * currency or percent sign may stand beside it, and it is read in the Workspace's Number Style (numbers.ts). Without one
 * the whole reply is its words, so that no value changes. `unclear` holds what a Correction line says where that is no
 * number that reads one way ("4.300" where "." is the decimal mark, "about 4300") and no later line gives one: the
 * caller then decides nothing by the other words ("approved"), and tells the person how to write it. */
export function parseReply(text: string, style: NumberStyle): { body: string; correction: number | null; unclear?: string } {
  let unclear: string | undefined;
  for (const line of correctionLines(text)) {
    const at = runEnd(text, line.after, /\s*/y);
    // Nothing follows: there is no Correction to speak of.
    if (at >= text.length) continue;
    const said = text.slice(at, runEnd(text, at, ANY)).trim();
    const written = correctionNumber(said);
    // ".5" is 0.5.
    const digits = written?.replace(/^([-+]?)([.,])/, "$10$2");
    const correction = digits === undefined || otherStyleReading(digits, style) !== null ? null : readNumber(digits, style);
    if (correction === null) { unclear ??= said.slice(0, 40); continue; }
    // Only the line that proposes the value is not part of the words.
    return { body: (text.slice(0, line.from) + text.slice(runEnd(text, line.after, ANY))).trim(), correction };
  }
  return { body: text.trim(), correction: null, ...(unclear === undefined ? {} : { unclear }) };
}

/** How to write a Correction, said where its number could not be read. */
export const correctionHelp = (said: string): string => `No correction was proposed, and nothing was approved or confirmed: “${said.slice(0, 40)}” could not be read as one number. Write the number alone, without thousands separators, such as “Correction: 4300”.`;

const ANY = /.*/y;
const LINE_BREAK = /[\n\r\u2028\u2029]/;

/** Where the run that this sticky pattern matches ends, from a position. */
function runEnd(text: string, from: number, run: RegExp): number {
  run.lastIndex = from;
  run.exec(text);
  return run.lastIndex;
}

/** Every "Correction:" that opens a line, white space aside: where its match starts (the first line start in the white
 * space before the word) and the position after its colon. */
function correctionLines(text: string): { from: number; after: number }[] {
  const lines: { from: number; after: number }[] = [];
  for (const word of text.matchAll(/correction/gi)) {
    let from = word.index;
    while (from > 0 && /\s/.test(text[from - 1])) from--;
    if (from > 0) {
      while (from < word.index && !LINE_BREAK.test(text[from])) from++;
      if (from === word.index) continue;
      from++;
    }
    const colon = runEnd(text, word.index + word[0].length, /\s*/y);
    if (text[colon] === ":") lines.push({ from, after: colon + 1 });
    // Without a colon only a number on the same line counts, so a sentence that goes on is no Correction.
    else if (/^[^\S\n\r\u2028\u2029]+(?:[€$£]\s?)?[-+]?\d/.test(text.slice(word.index + word[0].length, word.index + word[0].length + 40))) lines.push({ from, after: word.index + word[0].length });
  }
  return lines;
}

// A currency or percent sign that may stand before or after a Correction's number.
const BESIDE = "(?:[€$£%]|eur|euros?|usd|chf|gbp|dollars?|pounds?)";
const BEFORE = new RegExp(`^${BESIDE}[ \\t\\p{Zs}]?`, "iu");
const AFTER = new RegExp(`[ \\t\\p{Zs}]?${BESIDE}$`, "iu");

/** The number a Correction's line holds: a sign, then digits, points, commas and spaces, with at least one digit and
 * nothing else but a currency or percent sign, and one full stop or comma to end it. Null when the line says anything
 * else. A long line is not looked into. */
function correctionNumber(said: string): string | null {
  if (said.length > 60) return null;
  const number = said.replace(/[.,]$/, "").replace(BEFORE, "").replace(AFTER, "").trim();
  return /^[-+]?[\d.,\t\v\f\ufeff\p{Zs}]*$/u.test(number) && /\d/.test(number) ? number : null;
}

/** The headline of an event, in plain words, shared by every connector. */
export function headline(e: DeliveryEvent): string {
  const who = e.sender.name.split(" ")[0];
  const about = `${e.action.metric}, ${e.action.period}`;
  switch (e.kind) {
    case "question": return `${who} asks you about ${about}`;
    case "task": return `${who} assigned you a task on ${about}${e.action.due ? `, due ${e.action.due}` : ""}`;
    case "reminder": return `Reminder: your task on ${about}${e.action.due ? ` is due ${e.action.due}` : " is still open"}${e.action.via ? ` (via ${e.action.via})` : ""}`;
    case "reply": return `${who} replied on ${about}`;
    case "correction": return `${who} proposes a correction for ${about}`;
    case "decision": return `${who} ${e.text === "accepted" ? "accepted" : "declined"} your correction for ${about}`;
    case "closed": return `${who} closed the ${e.action.kind} on ${about}`;
    case "done": return `${who} marked the task on ${about} as done`;
    case "prompt": return `Value needed: ${about}`;
  }
}
