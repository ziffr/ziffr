// Reading "ask Anna why cost went up" and "give Anna a task to add a note to Revenue by Friday" out of a chat message
// (GLOSSARY: Question, Task, Ask Ziffr, Chat Connection). Pure: no database, no model; English and German. This only reads
// the fixed words; who "Anna" is and which Metric is meant is settled against what the asker may see in chat-ask-person.ts.
// Untrusted input (AGENTS.md rule 4): a message is cut to 700 characters, only fixed verbs are read, and the words after them are
// handed on as plain text, never used to build a query.

/** What a message asks of "ask a person": to put a Question or Task (`lead` holds the person's name, and `body` the words where the verb gave an edge between them), to say yes to a prepared one, or to pick a numbered choice. */
export type AskPersonCommand =
  | { op: "ask"; kind: "question" | "task"; lead: string; body: string | null }
  | { op: "confirm"; code: number }
  | { op: "pick"; n: number };

const clean = (s: string): string => s.normalize("NFC").replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/\s+/g, " ").trim();

/** The longest message that is read. */
export const ASK_PERSON_CHARS = 700;

const TASK_EN = [
  /^(?:please\s+)?(?:give|assign)\s+(.+?)\s+(?:a|the)\s+task(?:\s*[:,-]\s*|\s+(?:to|for)\s+|\s+)(.+)$/i,
  /^(?:please\s+)?task\s+(?:for\s+)?(.+?)\s*[:-]\s*(.+)$/i,
  /^(?:please\s+)?(?:make|create)\s+(?:a\s+)?task\s+for\s+(.+?)\s*[:,-]\s*(?:to\s+)?(.+)$/i,
];
const TASK_DE = [
  /^(?:bitte\s+)?(?:gib|gebe|stelle?)\s+(.+?)\s+(?:eine|die)\s+aufgabe(?:\s*[:,-]\s*|\s+(?:zu|f(?:ü|ue)r)\s+|\s+)(.+)$/i,
  /^(?:bitte\s+)?aufgabe\s+(?:f(?:ü|ue)r|an)\s+(.+?)\s*[:-]\s*(.+)$/i,
];
const ASK_EN = /^(?:please\s+)?(?:ask|question)\s+(.+)$/i;
const ASK_DE = /^(?:bitte\s+)?frag(?:e)?\s+(.+)$/i;
const CONFIRM = /^(?:yes|ja)\s+(?:send|senden|sende|schick|schicke)\s+(\d{3,9})[\s!.]*$/i;
const PICK = /^(?:pick|choose|w(?:ä|ae)hle|nimm)\s+(\d{1,2})[\s!.]*$/i;

/** Reads the fixed words of asking a person ("ask Anna why ...", "give Anna a task to ...", "frag Anna ...", "yes send 4711", "pick 2"), or null. Pure. */
export function readAskPersonCommand(text: string): AskPersonCommand | null {
  const t = clean(text).slice(0, ASK_PERSON_CHARS);
  const yes = CONFIRM.exec(t);
  if (yes) return { op: "confirm", code: Number(yes[1]) };
  const pick = PICK.exec(t);
  if (pick) return { op: "pick", n: Number(pick[1]) };
  for (const re of [...TASK_EN, ...TASK_DE]) {
    const m = re.exec(t);
    if (m && m[1].length <= 80 && m[2].trim()) return { op: "ask", kind: "task", lead: m[1].trim(), body: m[2].trim().replace(/^(?:to|zu)\s+/i, "") };
  }
  const q = ASK_EN.exec(t) ?? ASK_DE.exec(t);
  if (q && q[1].trim()) return { op: "ask", kind: "question", lead: q[1].trim(), body: null };
  return null;
}

/** The short number a person sends back to say yes ("yes send 48213"): five digits taken from the proposal's own id, so it is not guessed from the words. */
export function confirmCode(proposalId: string): number {
  return 10000 + (parseInt(proposalId.replace(/-/g, "").slice(0, 8), 16) % 90000);
}

const fold = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const WORD_END = /[^\p{L}\p{Nd}]/u;

/** The people whose name the start of `lead` is: those whose whole name opens it, else those whose first name does. `rest` is what follows the name ("why cost went up"). A name must end at a word edge ("Ann" is not the start of "Anna"). */
export function namesAtStart<P extends { name: string }>(lead: string, people: readonly P[]): { found: P[]; rest: string; whole: boolean } {
  const text = fold(lead);
  const at = (name: string): number => {
    const n = fold(name).trim();
    if (!n || !text.startsWith(n)) return -1;
    const next = text.charAt(n.length);
    return next === "" || WORD_END.test(next) ? n.length : -1;
  };
  const whole = people.filter((p) => at(p.name) > 0);
  if (whole.length) return { found: whole, rest: lead.slice(at(whole[0].name)).replace(/^[\s,:;-]+/, "").trim(), whole: true };
  const firsts = people.filter((p) => at(p.name.trim().split(/\s+/)[0] ?? "") > 0);
  if (!firsts.length) return { found: [], rest: lead, whole: false };
  return { found: firsts, rest: lead.slice(at(firsts[0].name.trim().split(/\s+/)[0])).replace(/^[\s,:;-]+/, "").trim(), whole: false };
}

/** What follows "me", "myself", "mich" or "mir" at the start of `lead`, or null when it does not open with one. */
export function selfWords(lead: string): string | null {
  const m = /^(?:me|myself|mich(?:\s+selbst)?|mir(?:\s+selbst)?)(?![\p{L}\p{Nd}])[\s,:;-]*(.*)$/iu.exec(lead.trim());
  return m ? m[1].trim() : null;
}

/** Whether the words after "ask me" are a Question to keep: not empty, and not a call to be asked for a value ("ask me now", "ask me for revenue", "frag mich nach Umsatz"), which goes on as before. */
export const asksSomething = (rest: string): boolean => rest !== "" && !/^(?:now|for|again|anything|something|jetzt|nach|nochmal|etwas|was)(?![\p{L}\p{Nd}])/iu.test(rest);

const DAYS: [RegExp, number][] = [
  [/^(?:monday|montag|mon|mo)$/, 1], [/^(?:tuesday|dienstag|tue|di)$/, 2], [/^(?:wednesday|mittwoch|wed|mi)$/, 3],
  [/^(?:thursday|donnerstag|thu|do)$/, 4], [/^(?:friday|freitag|fri|fr)$/, 5], [/^(?:saturday|samstag|sat|sa)$/, 6], [/^(?:sunday|sonntag|sun|so)$/, 0],
];
const addDays = (day: string, n: number): string => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** The due day a trailing "by Friday", "until 2026-12-31", "bis morgen" names, counted from `today` (the Workspace's day, yyyy-mm-dd), and the words without it. A phrase that is no day stays in the words. */
export function dueOf(words: string, today: string): { text: string; due: string | null } {
  const m = /^(.*?)[\s,]+(?:by|until|due|before|bis|spätestens|spaetestens)\s+([\p{L}\p{Nd}.-]{2,12})[\s.!]*$/iu.exec(words);
  if (!m || !m[1].trim()) return { text: words, due: null };
  const w = fold(m[2]);
  const rest = m[1].trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(w);
  if (iso) {
    const ok = !Number.isNaN(Date.parse(w)) && new Date(`${w}T00:00:00Z`).toISOString().slice(0, 10) === w && w >= today && w <= addDays(today, 366);
    return ok ? { text: rest, due: w } : { text: words, due: null };
  }
  if (w === "today" || w === "heute") return { text: rest, due: today };
  if (w === "tomorrow" || w === "morgen") return { text: rest, due: addDays(today, 1) };
  const dow = DAYS.find(([re]) => re.test(w))?.[1];
  if (dow === undefined) return { text: words, due: null };
  const now = new Date(`${today}T00:00:00Z`).getUTCDay();
  return { text: rest, due: addDays(today, ((dow - now + 7) % 7) || 7) };
}
