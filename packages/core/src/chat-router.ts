// The one router for a message written to Ziffr in a chat app (spec 0119, "How Ziffr decides what a message is";
// GLOSSARY: Ask Ziffr, Chat Connection, Quick add, Metric): a fixed ladder, first fit wins, that Slack, Telegram, Teams
// and WhatsApp all use, so the order cannot differ between apps. The adapters prove who wrote and send the answer; this
// file decides only which step takes the message.
// It is pure: text in, a decision out. It records nothing, reads no database and calls no model, and the Metric names
// it is given are the person's own, held in memory and matched as plain text, never put into a query (AGENTS.md rule 4).
// Security: a message that reads as a question is never a value (`unasked_value` is never returned for one); where it
// holds one Metric and one number it is offered as "Did you mean to record 42 for Revenue?" and nothing is recorded
// until a press of Yes, which goes through the existing Quick add choice button and its checks.
import { readAskPersonCommand } from "./chat-ask-person-read";
import { CAPTURE_CHARS, figuresMentioned, readCapture, type CaptureContext, type CaptureFigure } from "./capture-reading";

/** The chat apps. */
export type ChatApp = "slack" | "telegram" | "teams" | "whatsapp";

/** The most characters a chat question may have; a longer message that is not a value goes to the last step. */
export const CHAT_QUESTION_CHARS = 300;

/** What a message is about, from the first fixed word. */
export type ChatCommand = "workspace" | "stop" | "help" | "my_metrics" | "greeting" | "thanks" | "undo" | "round_up" | "my_week" | "forget" | "ask_person" | "waiting" | "act" | "create_metric";

/** The shapes step 4 knows (spec 0119): each is answered by a rule, no model. */
export type ChatShape = "home" | "round_up" | "one_metric" | "my_week" | "who_not_answered" | "why";

/** What the router decides. `step` is the rung of the ladder. */
export type Routed =
  /** 1: a reply or a button press to something Ziffr sent: the answer rules decide, nothing is guessed. */
  | { step: 1 }
  /** 2: a fixed word or command. `argument` is the rest after `workspace`; `period` the word of a Round-up. */
  | { step: 2; command: ChatCommand; argument: string; period: "week" | "month" | null }
  /** 3: a value sent without being asked, for Quick add to read (it is no question). */
  | { step: 3; kind: "unasked_value" }
  /** 3: a question that holds one Metric and one number: asked back, never recorded. `keep` is the Metric's name and
   * the number as written, the message a yes records. */
  | { step: 3; kind: "did_you_mean"; metricId: number; number: string; keep: string }
  /** 4: a question of a known shape. `metricId` where it names one Metric of the person's; `periodWords` what was said of
   * the period. `hasNumber` says the message holds a digit. */
  | { step: 4; shape: ChatShape; metricId: number | null; periodWords: string; hasNumber: boolean }
  /** 5: everything else (a model, where the Workspace has one; else the fixed reply). */
  | { step: 5; hasNumber: boolean };

/** What the router is given. */
export type RouteInput = {
  app: ChatApp;
  text: string;
  /** A reply to a message of Ziffr's, or a button press. */
  reply: boolean;
  /** The Metrics the person may name here, as Quick add reads them. */
  figures: readonly CaptureFigure[];
  context: CaptureContext;
};

const clean = (s: string) => s.normalize("NFKC").trim();
const lower = (s: string) => clean(s).toLowerCase();
const DIGIT = /\p{Nd}/u;
const NUMBER_TOKEN = /[+\-−]?\p{Nd}(?:[\p{Nd}.,'’]*\p{Nd})?/gu;

const QUESTION_WORDS = new Set([
  "how", "what", "why", "who", "whom", "when", "where", "which", "is", "are", "do", "does", "did", "can", "should", "will",
  "wie", "was", "warum", "wieso", "weshalb", "wer", "wann", "wo", "welche", "welcher", "ist", "sind", "hat", "haben", "kann", "soll", "wird",
]);
/** Words that may stand beside a Metric and a number without adding a meaning of their own. */
const FILLER = new Set([
  "a", "an", "the", "for", "of", "to", "in", "i", "me", "my", "we", "us", "our", "it", "record", "much", "many", "that", "this",
  "der", "die", "das", "den", "dem", "für", "fuer", "von", "ein", "eine", "ich", "wir", "es", "viel", "viele", "auf", "zu", "im", "unser", "unsere",
]);
/** Words of a period, in English and German: what may stand beside a Metric's name for a lookup. */
const PERIOD_WORDS = new Set([
  "in", "of", "for", "last", "this", "past", "previous", "current", "week", "month", "year", "quarter", "yesterday", "today", "week", "im", "vom", "letzte", "letzten", "letzter", "diese", "diesen", "dieser", "dieses", "woche", "monat", "jahr", "quartal", "gestern", "heute", "vorige", "vorigen",
  "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december",
  "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
  "januar", "februar", "märz", "maerz", "mai", "juni", "juli", "oktober", "dezember", "okt", "dez", "mär",
]);

const GREETING = /^\/?(?:(?:hi|hello|hey|hallo|moin|good (?:morning|afternoon|evening)|guten (?:morgen|tag|abend))(?:[\s,]+(?:there|ziffr))?[\s,!.]*)?(?:(?:help(?: me)?|hilfe|start|\?|(?:how can you|can you) help(?: me)?|what can you do|what do you do|who are you|how does (?:this|it) work)[\s!.?]*)?$/i;
const THANKS = /^(?:thanks|thank you|thx|ty|danke|danke schön|danke sehr|vielen dank|dankeschön)(?:[\s,]+(?:ziffr|so much|a lot))?[\s!.]*$/i;
// Calls for help in either language: the fixed help text answers them, with or without a model key (a model would only say less).
const HELP_WORDS = "help(?: me)?|hilfe|\\?|(?:how can you|can you|could you) help(?: me)?|what can you do(?: for me)?|what do you do|who are you|how does (?:this|it) work|how you can help(?: me)?|what you can do(?: for me)?(?: here)?|what can you do(?: for me)? here|was du kannst|was du (?:f(?:ü|ue)r mich )?(?:tun|machen) kannst|was kannst du(?: (?:alles|f(?:ü|ue)r mich tun))?|wie kannst du mir helfen|kannst du mir helfen|wer bist du|wie funktioniert (?:das|es)";
const HELP = new RegExp(`^\\/?(?:${HELP_WORDS})[\\s!.?]*$`, "i");
// "My Metrics" (or "my numbers") in either language, also in the word order of a non-native speaker ("which numbers I have"): answered from the Metrics the person may see, no model.
const OWN = "(?:metrics|numbers|kpis)";
const EIGENE = "(?:metriken|kennzahlen|zahlen)";
const MY_METRICS = new RegExp(`^(?:(?:which|what) ${OWN} (?:(?:do i|i) (?:have|see)|can i see|i can see|are there|there are)(?: here| in ziffr)?|(?:list|show)(?: me)?(?: all)?(?: of)?(?: my)? ${OWN}|my ${OWN}|welche ${EIGENE} (?:habe ich|ich habe|gibt es|es gibt|kann ich sehen|ich sehen kann)(?: hier)?|meine ${EIGENE}|(?:zeig|zeige)(?: mir)?(?: meine| alle)? ${EIGENE}|liste (?:meine|alle) ${EIGENE})[\\s!.?]*$`, "i");
// Politeness around the word changes nothing; any further word does (chat-say.ts then says to send "undo").
const UNDO = /^\/?(?:(?:please|pls|bitte)[\s,]+)?(?:undo|rückgängig|rueckgaengig)(?:[\s,]+(?:that|it|this|das))?(?:[\s,]+(?:please|pls|bitte))?[\s!.]*$/i;
const ROUND_UP = /^(?:round-?up|round up)[\s!.]*$/i;
// "What is waiting for me" and "my tasks", in either language: the numbered list of what only the person can do now, no model.
const WAITING = /^\/?(?:waiting|what(?:'s| is| are) waiting(?: for me)?|what do i have to do|my (?:tasks|to-?dos?|questions|approvals|open items)|what(?:'s| is) on my plate|was wartet(?: auf mich)?|was liegt (?:bei mir )?an|meine (?:aufgaben|fragen|freigaben)|offene aufgaben)[\s!.?]*$/i;
const MY_WEEK = /^(?:my week|meine woche|my schedule|mein plan)[\s!.]*$/i;
// "Forget this" (spec 0128): the whole message, in English or German; "forget this Metric" is not one. Answered by the shared router, never by an adapter.
const FORGET = /^\/?(?:forget (?:this|that|everything|our conversation)|start over|vergiss (?:das|es|alles|unser gespr(?:ä|ae)ch)|neu anfangen)[\s!.?]*$/i;
const WORKSPACE = /^\/?workspace(?:@\w{1,64})?(?:\s+([\s\S]*))?$/i;
const STOP = /^\/?stop(?:@\w{1,64})?(?:\s+all)?[\s!.]*$/i;

const SHAPES: [ChatShape, RegExp][] = [
  ["home", /\b(?:how are we doing|how(?:'s| is) it going|how are things|how are we|how we (?:are )?(?:doing|going)|how we doing|how are we going|wie wir stehen|wie l(?:ä|ae)uft(?:'s| es)?|wie geht(?:'s| es)|wie stehen wir|wie sieht es aus)\b/i],
  ["my_week", /\b(?:what(?:'s| is) due|what do i (?:owe|have to)|what is open for me|was ist f(?:ä|ae)llig|was muss ich|was ist offen)\b/i],
  ["who_not_answered", /\bwho (?:has|have|hasn't|haven't)(?: not|n't)? (?:answered|replied|submitted|sent|responded)\b|\bwer hat (?:noch )?(?:nicht )?(?:geantwortet|geliefert|abgegeben|eingetragen)\b/i],
];
const WHY = /^(?:why|warum|wieso|weshalb)\b/i;
const ONE = /^(?:how(?:'s| is| are)|what(?:'s| is| are)|wie (?:ist|steht|sind)|wie l(?:ä|ae)uft|was ist)\b/i;

// A greeting in front of a request, to be taken off; and the whole request "how are we doing" in the word orders people use.
const GREETING_FIRST = /^(?:hi|hello|hey|hallo|moin|good (?:morning|afternoon|evening)|guten (?:morgen|tag|abend))(?![\p{L}\p{Nd}])(?:[\s,]+(?:there|ziffr)(?![\p{L}\p{Nd}]))?[\s,!.:–-]*/iu;
const HOME_WHOLE = /^(?:how (?:are we(?: doing| going)?|we are (?:doing|going)|we (?:doing|going)|are things|(?:is|'s) it going)|how's it going|wie (?:l(?:ä|ae)uft(?:'s| es)|stehen wir|wir stehen|sieht es aus))$/i;

/** A request that only reads (what works, my Metrics, how are we doing) with a greeting in front, punctuation, or two of
 * them in one message ("which numbers I have? And what you can do?"). Every part must be such a request, and a message
 * with a digit is never one, so nothing that records or changes anything is read here (no undo, stop, yes or forget). */
function readRequest(text: string, figures: readonly CaptureFigure[]): Routed | null {
  if (text.length > CHAT_QUESTION_CHARS || DIGIT.test(text)) return null;
  const rest = text.replace(GREETING_FIRST, "");
  if (startsWithName(rest, figures)) return null;
  const parts = rest.split(/[?？!.;,]+|\s(?:and|und)\s(?=(?:what|which|how|was|welche|wie)\s)/i)
    .map((p) => p.trim().replace(/^(?:(?:and|und|also|so)\s+)+/i, "").replace(/(?:^|\s+)(?:please|bitte)$/i, ""))
    .filter(Boolean);
  const found = new Set<"help" | "my_metrics" | "home">();
  for (const p of parts) {
    if (HELP.test(p)) found.add("help");
    else if (MY_METRICS.test(p)) found.add("my_metrics");
    else if (HOME_WHOLE.test(p)) found.add("home");
    else return null;
  }
  if (found.has("home")) return found.size === 1 ? { step: 4, shape: "home", metricId: null, periodWords: "", hasNumber: false } : null;
  if (!found.size) return null;
  const command = found.has("my_metrics") ? "my_metrics" : "help";
  // `argument` "help" on my_metrics: both were asked, so both are answered.
  return { step: 2, command, argument: command === "my_metrics" && found.has("help") ? "help" : "", period: null };
}

/** The words of a message that are not a Metric's name, with the Metric names (given longest first) taken out. */
function without(text: string, names: string[]): string {
  let rest = lower(text);
  for (const n of names) rest = rest.split(n).join(" ");
  return rest;
}
/** The names a figure answers to, lower case, longest first. */
const namesOf = (figures: readonly CaptureFigure[]) =>
  figures.flatMap((f) => [f.name, ...f.otherNames]).map(lower).filter(Boolean).sort((a, b) => b.length - a.length);

/** Whether the message begins with a Metric's own name: then its first word is not read as a question word. */
function startsWithName(text: string, figures: readonly CaptureFigure[]): boolean {
  const t = lower(text);
  return namesOf(figures).some((n) => t.startsWith(n) && !/[\p{L}\p{Nd}]/u.test(t.charAt(n.length)));
}

/** Whether a message reads as a question: it ends in a question mark, or begins with a question word that is not the
 * start of a Metric's name (spec 0119, rule 1). */
export function readsAsQuestion(text: string, figures: readonly CaptureFigure[]): boolean {
  const t = clean(text);
  if (/[?？]$/.test(t)) return true;
  if (startsWithName(t, figures)) return false;
  const first = /^[\p{L}']+/u.exec(t.toLowerCase())?.[0] ?? "";
  return QUESTION_WORDS.has(first) || /^(?:how|what)'s$/.test(first);
}

// Words that are German and not English: one is enough to read a message as German.
const GERMAN_ONLY = /[äöüß]|\b(?:wie|warum|wieso|wann|welche[rsmn]?|ist|sind|haben|kann|soll|wird|hilfe|danke|bitte|meine|woche|monat|nicht|ich|wir|und|umsatz|viel|hoch|bedeutet|zeige|zeig|gibt|letzten?|vorher|davor|rückgängig|vergiss|anfangen|gespr(?:ä|ae)ch)\b/i;
// German function words that are also ordinary English words ("was", "die", "an", "in", "hat", "wo"): only several of them together, with no English function word beside them, read as German.
const GERMAN_SHARED = /\b(?:was|wer|wo|die|der|das|den|dem|des|ein|eine|im|von|zu|mit|für|auf|es|sie|hat|war)\b/gi;
const ENGLISH_WORDS = /\b(?:the|a|is|are|of|to|and|for|what|how|did|do|does|we|you|our|it|this|that|with|right|not|than|then|last|month|week|he|she|they|i|his|her|my|be|by|at|on|up|as|or|if|so|but|had|has|have|been|were|will|can|would)\b/i;
/** The language a fixed reply is written in: German where the message holds a German-only word (or umlaut), or at least two shared German function words and no English one; else English. "Revenue ... was 1,900, right?" is English. */
export function languageOf(text: string): "en" | "de" {
  if (GERMAN_ONLY.test(text)) return "de";
  return (text.match(GERMAN_SHARED)?.length ?? 0) >= 2 && !ENGLISH_WORDS.test(text) ? "de" : "en";
}

/** Whether a message is only a greeting or a call for help (spec 0076: the Teams app answers it with what it does). */
export const isGreeting = (text: string): boolean => text !== "" && text.length <= 80 && GREETING.test(text);

/** What a person may do to an item of their waiting list from chat. `n` is the number the list showed them; "yes" confirms the one change
 * waiting for a yes. Nothing a person types holds an id or a code: the server remembers what was shown. */
export type ActCommand =
  | { verb: "done" | "close" | "approve"; n: number }
  | { verb: "reply" | "send_back"; n: number; body: string }
  | { verb: "yes"; /** The change a "yes approve" style yes names; it confirms only a waiting change of that kind. */ confirms?: "approve" | "done" | "close" | "reply" | "send_back" };

const VERBS: [RegExp, ActCommand["verb"]][] = [
  [/^(?:done|erledigt)$/i, "done"],
  [/^(?:close|schlie(?:ß|ss)en)$/i, "close"],
  [/^(?:approve|genehmigen|freigeben)$/i, "approve"],
];
/** Reads the fixed words of an act on the waiting list ("done 2", "close 3", "approve 1", "reply 2 text", "send back 1 text", and a plain "yes"), or null. Pure. */
export function readActCommand(text: string): ActCommand | null {
  const t = clean(text).slice(0, 700);
  // A plain yes (with the verb it confirms, if one is said): it holds no number and no code.
  const yes = /^(?:yes|ja|ok|okay)(?:\s+(approve|done|close|send back|reply|genehmigen|freigeben|erledigt|schlie(?:ß|ss)en|zur(?:ü|ue)ckgeben|antworten?))?[\s!.]*$/i.exec(t);
  if (yes) {
    const w = (yes[1] ?? "").toLowerCase();
    const confirms = !w ? undefined : /^(?:approve|genehmigen|freigeben)$/.test(w) ? "approve" : /^(?:done|erledigt)$/.test(w) ? "done" : /^(?:close|schlie)/.test(w) ? "close" : /^(?:send back|zur)/.test(w) ? "send_back" : "reply";
    return confirms ? { verb: "yes", confirms } : { verb: "yes" };
  }
  const one = /^(\S+)\s+(\d{1,3})[\s!.]*$/.exec(t);
  if (one) {
    const verb = VERBS.find(([re]) => re.test(one[1]))?.[1];
    if (verb === "done" || verb === "close" || verb === "approve") return { verb, n: Number(one[2]) };
  }
  const words = /^(?:(reply|antworten?)|(send back|zur(?:ü|ue)ckgeben|zur(?:ü|ue)ckschicken))\s+(\d{1,3})\s+([\s\S]{1,500})$/i.exec(t);
  if (words) return { verb: words[1] ? "reply" : "send_back", n: Number(words[3]), body: words[4].trim() };
  return null;
}

// A request to create a new Metric ("please make for me new number: ...", "erstelle eine neue Kennzahl"), in English or German and in the
// word order of a non-native speaker. Chat cannot create one, so it is answered with how to and nothing is recorded: it must be read
// before step 3, or a number further on in the message would reach Quick add.
const NOUN = "(?:number|metric|kpi|figure)";
const LEAD_EN = "(?:(?:ok(?:ay)?|hi|hello|hey|please|pls|plz|so|and|yes|now|ziffr)[\\s,.!:]+)*";
const ASKING_EN = "(?:(?:can|could|would|will) (?:you|i|we) (?:please )?|how (?:do|can) (?:i|we) |(?:i|we) (?:want|need|would like|wish)(?: to)? |i'd like(?: to)? |let'?s )";
const VERB_EN = "(?:make|create|add|set ?up|start|build|define|register|open|track|have)";
const ME = "(?:(?:for )?(?:me|us) )?(?:please )?";
const A = "(?:(?:a|an|one|another) )?";
const LEAD_DE = "(?:(?:ok(?:ay)?|hallo|hi|hey|bitte|so|und|ja|ziffr)[\\s,.!:]+)*";
const ASKING_DE = "(?:(?:kannst|könntest|koenntest) du |(?:ich|wir) (?:will|möchte|moechte|brauche|wollen|möchten|brauchen) |wie (?:lege|erstelle|mache) ich )";
const VERB_DE = "(?:erstell(?:e|en)?|leg(?:e|en)?|mach(?:e|en)?|erzeug(?:e|en)?|füg(?:e|en)?)";
const FILL_DE = "(?:(?:du|mir|uns|bitte|mal|für mich|fuer mich|eine|einen|ein|noch) )*";
const NOUN_DE = "(?:zahl|metrik|kennzahl)";
const CREATE: RegExp[] = [
  // "make for me new number", "I want a new metric", "create a KPI".
  `^${LEAD_EN}(?:${ASKING_EN}(?:${VERB_EN} )?|${VERB_EN} )${ME}${A}(?:new ${NOUN}|metric|kpi)(?![\\p{L}\\p{N}])`,
  // "new number: bread" and "new metric", with no verb: only where a colon follows or nothing does, so "new number 42" stays a value.
  `^${LEAD_EN}${A}new ${NOUN}(?:\\s*:|[\\s.!?]*$)`,
  `^${LEAD_DE}(?:${ASKING_DE}${FILL_DE}(?:${VERB_DE} )?|${VERB_DE} )${FILL_DE}(?:neue[ns]? ${NOUN_DE}|metrik|kennzahl)(?![\\p{L}\\p{N}])`,
  `^${LEAD_DE}${FILL_DE}(?:neue ${NOUN_DE}(?:\\s*:|[\\s.!?]*$)|(?:neue )?(?:metrik|kennzahl|neue zahl) (?:anlegen|erstellen))`,
].map((p) => new RegExp(p, "iu"));

/** Whether a message asks for a new Metric to be made. "Add a new number for Revenue: 42", naming a Metric the person has, is a value. */
export function asksForNewMetric(text: string, figures: readonly CaptureFigure[] = []): boolean {
  const t = clean(text).replace(/\s+/g, " ");
  const found = CREATE.map((re) => re.exec(t)).find(Boolean);
  if (!found || startsWithName(t, figures)) return false;
  const after = /^\s*(?:for|of|für|fuer|von)\s+(.*)$/iu.exec(t.slice(found[0].length))?.[1];
  return after === undefined || !startsWithName(after, figures);
}

/** What chat says to a request for a new Metric: it cannot create one, nothing was recorded, and where to do it. */
export const createMetricReply = (language: "en" | "de", site: string): string =>
  language === "de"
    ? `Im Chat kann ich keine neue Metrik anlegen, und ich habe nichts erfasst. Öffne dafür Ziffr und wähle „New metric“: ${site}/metrics/new Oder bitte deinen eigenen Assistenten über MCP, sie anzulegen: https://docs.ziffr.net/guides/mcp/`
    : `I cannot create a new Metric from chat, and nothing was recorded. To add one, open Ziffr and choose New metric: ${site}/metrics/new Or ask your own assistant over MCP to create it: https://docs.ziffr.net/guides/mcp/`;

/** Looks for a fixed word or command. */
function fixedWord(text: string, figures: readonly CaptureFigure[]): Extract<Routed, { step: 2 }> | null {
  const t = clean(text);
  const at = (command: ChatCommand, argument = "", period: "week" | "month" | null = null): Extract<Routed, { step: 2 }> => ({ step: 2, command, argument, period });
  const ws = WORKSPACE.exec(t.slice(0, 600));
  if (ws) return at("workspace", (ws[1] ?? "").trim().slice(0, 250));
  if (STOP.test(t)) return at("stop");
  if (asksForNewMetric(t, figures)) return at("create_metric");
  if (UNDO.test(t)) return at("undo");
  if (HELP.test(t)) return at("help");
  // A Metric literally named like the phrase is looked up by its name, as for "my metrics".
  if (FORGET.test(t) && !startsWithName(t, figures)) return at("forget");
  // A Metric literally named like the phrase is looked up by its name, as readsAsQuestion does for question words.
  if (MY_METRICS.test(t) && !startsWithName(t, figures)) return at("my_metrics");
  // "ask Anna why ...", "give Anna a task ...", "yes send 48213", "pick 2" (spec 0123): a Metric literally named like the words is looked up by its name.
  if (readAskPersonCommand(t) && !startsWithName(t, figures)) return at("ask_person", t.slice(0, 700));
  const ask = /^\/ziffr(?:@\w{1,64})?(?:\s+([\s\S]*))?$/i.exec(t);
  if (ask) {
    const arg = (ask[1] ?? "").trim().toLowerCase().replace(/[\s!.]+$/, "");
    if (!arg) return at("round_up");
    if (arg === "week" || arg === "month") return at("round_up", "", arg);
    if (MY_WEEK.test(arg)) return at("my_week");
    return null;
  }
  const bare = t.toLowerCase().replace(/[\s!.]+$/, "");
  if (bare === "week" || bare === "woche") return at("round_up", "", "week");
  if (bare === "month" || bare === "monat") return at("round_up", "", "month");
  if (ROUND_UP.test(t)) return at("round_up");
  if (WAITING.test(t) && !startsWithName(t, figures)) return at("waiting");
  // "done 2", "reply 3 ...", "yes": acting on an item of the waiting list; the words are read in chat-waiting.ts.
  if (readActCommand(t) && !startsWithName(t, figures)) return at("act", t.slice(0, 700));
  if (MY_WEEK.test(t)) return at("my_week");
  if (THANKS.test(t)) return at("thanks");
  if (isGreeting(t)) return at("greeting");
  return null;
}

/** The one Metric and the one number of a question, and the words a yes records, where the question holds nothing else
 * (so a period or a unit is never dropped); null otherwise. The reading is Quick add's own, which records nothing. */
function didYouMean(text: string, figures: readonly CaptureFigure[], context: CaptureContext): Extract<Routed, { step: 3; kind: "did_you_mean" }> | null {
  const named = figuresMentioned(text, figures);
  if (named.length !== 1) return null;
  const [figure] = named;
  const numbers = clean(text).match(NUMBER_TOKEN) ?? [];
  if (numbers.length !== 1) return null;
  const left = without(text, namesOf([figure])).replace(NUMBER_TOKEN, " ");
  const words = left.split(/[^\p{L}]+/u).filter(Boolean);
  if (!words.every((w) => QUESTION_WORDS.has(w) || FILLER.has(w))) return null;
  const keep = `${figure.name} ${numbers[0]}`;
  const read = readCapture(keep, figures, context);
  return read.kind === "value" && read.figure === figure.id && read.period === null ? { step: 3, kind: "did_you_mean", metricId: figure.id, number: numbers[0], keep } : null;
}

/** The shape of a message for step 4, or null where none fits. */
function shapeOf(text: string, figures: readonly CaptureFigure[], question: boolean): { shape: ChatShape; metricId: number | null; periodWords: string } | null {
  const t = clean(text);
  const named = figuresMentioned(t, figures);
  const one = named.length === 1 ? named[0] : null;
  if (question) {
    for (const [shape, pattern] of SHAPES) if (pattern.test(t)) return { shape, metricId: null, periodWords: "" };
    if (WHY.test(t) && one) return { shape: "why", metricId: one.id, periodWords: "" };
  }
  if (!one) return null;
  // A Metric's name with a period beside it, with or without "how is": a lookup of its figure.
  const left = without(t, namesOf([one])).replace(ONE, " ");
  const words = left.split(/[^\p{L}]+/u).filter(Boolean);
  if (!words.every((w) => PERIOD_WORDS.has(w) || FILLER.has(w) || QUESTION_WORDS.has(w))) return null;
  if (!question && DIGIT.test(t)) return null;
  return { shape: "one_metric", metricId: one.id, periodWords: words.filter((w) => PERIOD_WORDS.has(w) && w !== "in" && w !== "of" && w !== "for").join(" ") };
}

/** Decides which step of the ladder takes this message (spec 0119). First fit wins; nothing is read from outside and
 * nothing is done. A message that reads as a question is never `unasked_value`. */
export function routeMessage(input: RouteInput): Routed {
  const { text, reply, figures, context } = input;
  if (reply) return { step: 1 };
  const t = clean(text);
  const hasNumber = DIGIT.test(t);
  const word = fixedWord(t, figures);
  if (word) return word;
  const request = readRequest(t, figures);
  if (request) return request;
  const question = readsAsQuestion(t, figures);
  if (!question) {
    // A value attempt, even a muddled one, is Quick add's: its own answers stay. A message too long for Quick add is
    // answered by it too, with its own words.
    if (hasNumber) return { step: 3, kind: "unasked_value" };
    if (t.length > CAPTURE_CHARS) return { step: 3, kind: "unasked_value" };
  }
  if (t.length > CHAT_QUESTION_CHARS) return { step: 5, hasNumber };
  if (question && hasNumber) {
    const maybe = didYouMean(t, figures, context);
    if (maybe) return maybe;
  }
  const shape = shapeOf(t, figures, question);
  return shape ? { step: 4, ...shape, hasNumber } : { step: 5, hasNumber };
}

/** The one reply where nothing fits and no step has code yet (spec 0119, rule 5): what works, where to go instead. */
export function cannotAnswerHere(language: "en" | "de"): string {
  return language === "de"
    ? "Das kann ich hier nicht beantworten. Das geht: wie läuft es, meine Woche, der Name einer Metrik mit einem Monat, warum sich eine Metrik geändert hat, oder eine Zahl wie Bestellungen 42. Offene Fragen kann dein eigener Assistent über MCP beantworten: https://docs.ziffr.net/guides/mcp/"
    : "I cannot answer that here. What works: how are we doing, my week, a Metric’s name with a month, why a Metric changed, or a number such as Orders 42. Your own assistant over MCP can answer open questions: https://docs.ziffr.net/guides/mcp/";
}

/** The short fixed answer to thanks. */
export const thanksReply = (language: "en" | "de"): string => (language === "de" ? "Gern geschehen." : "You are welcome.");

/** What the person is asked when a question holds a Metric and a number. */
export const didYouMeanWords = (language: "en" | "de", number: string, metric: string): string =>
  language === "de" ? `Meintest du, ${number} für ${metric} zu erfassen?` : `Did you mean to record ${number} for ${metric}?`;

/** The steps that need no Metric (1 and 2) for a message, where the person's Metrics are not at hand yet: a reply, or a
 * fixed word. Step 3 or later is answered as `unasked_value`, for the code that knows the person to route again. */
export function routeWords(app: ChatApp, text: string, reply: boolean): Routed {
  return routeMessage({ app, text, reply, figures: [], context: { style: "1,234.5", languages: [], today: "1970-01-01", yearStartOf: () => 1 } });
}

/** The fixed reply to "forget this": said only once the deletion is done (spec 0128; the answer counts nothing and calls no model). */
export const forgottenReply = (language: "en" | "de"): string =>
  language === "de" ? "Vergessen. Ich habe unser Gespräch und deine Fragen der letzten 24 Stunden gelöscht." : "Forgotten. I deleted our conversation and your last 24 hours of questions.";

/** Said where "forget this" could not be done, so "forgotten" is never claimed falsely. */
export const notForgottenReply = (language: "en" | "de"): string =>
  language === "de" ? "Das konnte ich gerade nicht vergessen. Versuche es in einer Minute noch einmal." : "I could not forget that right now. Try again in a minute.";
