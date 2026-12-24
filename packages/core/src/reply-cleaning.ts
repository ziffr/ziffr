// Cleaning a text reply before and after it is read (spec 0064; GLOSSARY: Prompt, Answer Language): what of an email
// was written now, which lines are a greeting or a signature, and a note's words as they may be kept. Pure. The words
// are in the Answer Languages' word files, so a language is data.
import { wordsFor } from "./numbers/period-words";
import { ANSWER_LANGUAGES, type AnswerWords } from "./numbers/languages";

/** Characters that show nothing and so hide a number from its reader: zero-width space, left-to-right and right-to-left
 * marks, the word joiner, the byte order mark. A non-breaking space is a space. */
const INVISIBLE = /[\u200b\u200e\u200f\u2060\ufeff]/g;
/** Direction overrides and isolates: next to a digit they make a sender see another number than the one the text holds ("\u202e21" shows as 12). */
const DIRECTION = /[\u202a-\u202e\u2066-\u2069]/;
/** Ziffr's own words that a reply never holds: a Prompt, a refusal, a reply address. Text below a quote that has them is the quote, not a reply. */
const OWN_WORDS = /for example 12[.,]5|What was .{1,200} for |Reply with just the number|Nothing was changed(?: yet)?[.:]|Nothing was (?:recorded[.:]|saved or changed)|Did you mean .{1,80}\? Reply yes|, reply yes\.|send the number alone\.|Saved as your note[.,:]|(?:Added to the|Proposed as a Correction in the) Thread: “|I can[’']t answer questions here|that offer is out of date|what is below adds up to|nothing is in from below yet|reply\+[A-Za-z0-9_-]{32}/i;

/** Whether the line at `i` opens a signature or says where the quoted message begins. */
function endsTheReply(lines: readonly string[], i: number): boolean {
  const line = lines[i];
  return /^-- ?$/.test(line) || /^-{2,}\s*(Original Message|Ursprüngliche Nachricht)/i.test(line) || opensHeaderBlock(lines, i) || namesTheQuoted(lines, i);
}

/** What the person wrote now: the text above the quoted message ("On … wrote:", "> …", "-----Original Message-----",
 * the German "Am … schrieb") and above a signature ("-- "), at most 5,000 characters. A message that begins with the
 * quoted one (an app that answers below it) has its words after the quoted block instead. */
export function newText(text: string): string {
  const reply = replyLines(text);
  // A number with a direction override beside it may read differently to the sender: nothing is taken, so the person is asked.
  // Only the words kept are tested: a mail app may put such marks around an address in the line it quotes.
  return /\p{N}/u.test(reply) && DIRECTION.test(reply) ? "" : reply;
}

/** Every way a line ends, for the one splitter of replyLines and replyHtmlText: they must agree, or a line the quoting
 * did not see could count as the reply. */
const LINE_BREAK = /\r\n?|[\n\v\f\u0085\u2028\u2029]/;

/** A mail header line ("From:", "Von:", "De :" …) of the header block of a quoted message. */
const HEADER = /^(From|Von|De|Van|Da|Sent|Gesendet|Envoyé|Enviado|Inviato|Verzonden|Date|Datum|Fecha|Data|To|An|À|Para|Aan|Cc|Subject|Betreff|Objet|Asunto|Oggetto|Onderwerp) ?:/i;

/** Outlook's header block in the other Answer Languages, and its ruler of underscores above such a block. "De:" alone
 * is an everyday line, so it counts only with a second header line under it. */
function opensHeaderBlock(lines: readonly string[], i: number): boolean {
  if (/^(De|Van|Da) ?: .+/i.test(lines[i])) return HEADER.test(lines[i + 1] ?? "");
  if (!/^_{10,}\s*$/.test(lines[i])) return false;
  const under = [lines[i + 1], lines[i + 2]].find((l) => l?.trim());
  return /^(From|Von|De|Van|Da) ?: /i.test(under ?? "");
}

function replyLines(text: string): string {
  const whole = String(text).slice(0, 100_000);
  const lines = whole.replace(INVISIBLE, "").replace(/\u00a0/g, " ").split(LINE_BREAK);
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // "From: \u2026" with words above it, or followed by another header line (Outlook's block), opens the quoted message.
    const header = /^(From|Von): .+/i.test(line) && (out.length > 0 || HEADER.test(lines[i + 1] ?? ""));
    if (/^>/.test(line) || endsTheReply(lines, i) || header) break;
    out.push(line);
  }
  const above = out.join("\n").trim();
  // Ziffr's own Prompt or refusal above the cut is the quote, not a reply.
  if (above) return OWN_WORDS.test(above) ? "" : above.slice(0, 5000);
  // Nothing above the quote: the reply may stand below a real quoted block (">" lines), as in Thunderbird. Only the lines after
  // the block's last ">" line count; with no such block, or words of Ziffr's own below it, nothing is taken.
  let last = lines.length - 1;
  while (last >= 0 && !/^>/.test(lines[last])) last--;
  if (last < 0) return "";
  const below: string[] = [];
  for (let i = last + 1; i < lines.length; i++) {
    if (endsTheReply(lines, i) || /^(From|Von): .+/i.test(lines[i])) break;
    below.push(lines[i]);
  }
  const reply = below.join("\n").trim();
  return OWN_WORDS.test(reply) ? "" : reply.slice(0, 5000);
}

// The line a mail app writes above the quoted message, in the Answer Languages. Only windows of at most 300 characters
// are tested, and every pattern is bounded, so no long line costs more than its length.
const WROTE = /\s(?:wrote|schrieb|a écrit|escribió|ha scritto|schreef|geschreven)(?=$|[\s:,])/i;
const ADDRESS = /<[^<>\s@]{1,100}@[^<>\s@]{1,100}>/;
const TIME = /(?:^|\D)\d{1,2}[:.h]\d{2}(?!\d)/;
const DATE = /(?:^|\D)\d{1,4}[./-]\d{1,2}[./-]\d{2,4}(?!\d)/;

// Without an address, only a line that ends in the verb and then the date or time is taken for a mail app's line.
const MARK = "(?:on|at|am|um|vom|le|à|el|a las|il|alle|op|om)";
const ENDS_IN_WHEN = new RegExp(
  `\\s(?:wrote|schrieb|a écrit|escribió|ha scritto|schreef|geschreven)(?:[ ,]{1,3}${MARK}){0,3}[ ,]{1,3}` +
    `(?:\\d{1,4}[./-]\\d{1,2}[./-]\\d{2,4}(?:,?(?: ${MARK})? \\d{1,2}[:.h]\\d{2})?|\\d{1,2}[:.h]\\d{2})(?: Uhr)?$`,
  "i",
);

/** Whether the line's end is the verb and the date or time, with no other number before them. */
function endsInWhen(line: string): boolean {
  const found = ENDS_IN_WHEN.exec(line.trimEnd());
  return !!found && !/\p{N}/u.test(line.slice(0, found.index));
}

/** Whether the line at `i`, alone or with the one or two after it (a mail app wraps a long one), says whose message is
 * quoted below. It may start with a date word ("On … wrote:", "Am … schrieb …:") or with the sender's name. */
function namesTheQuoted(lines: readonly string[], i: number): boolean {
  if (!attributionAt(lines, i)) return false;
  const next = lines[i + 1] ?? "";
  // A date word is an everyday word too ("Am", "Il"): when the header only starts on the next line, this one is the person's.
  if (startsWithDateWord(next) && attributionAt(lines, i + 1)) return false;
  // The same when a whole header of any shape follows and this line holds no date or time of its own.
  if (startsWithDateWord(lines[i]) && !holdsWhen(lines[i]) && attributionAt(lines, i + 1)) return false;
  // A whole header that begins with the bare address: only Ziffr's sender name above it belongs to it.
  if (/^</.test(next) && attributionAt(lines, i + 1)) return /Ziffr\s*$/i.test(lines[i]);
  // Words a person wrote right above the header must not be taken for its start: the later start wins, unless that line
  // is the wrapped address of the name on this one.
  return startsWithDateWord(lines[i]) || /^</.test(next) || !attributionAt(lines, i + 1);
}

/** Whether a line holds a time, a date or a year, as the first line of a wrapped header does. */
function holdsWhen(line: string): boolean {
  return TIME.test(line) || DATE.test(line) || /(?:^|\D)20\d\d(?!\d)/.test(line);
}

function startsWithDateWord(line: string): boolean {
  return /^(On|Am|Le|El|Il|Op) /i.test(line);
}

function attributionAt(lines: readonly string[], i: number): boolean {
  let joined = "";
  for (let n = i; n < i + 3 && lines[n]?.trim(); n++) {
    if (/^>/.test(lines[n])) return false;
    joined = n === i ? lines[n] : `${joined} ${lines[n]}`;
    if (joined.length > 300) return false;
    const said = joined.normalize("NFC").trim();
    if (!said.endsWith(":")) continue;
    // With a date word first, the verb is enough; the newer words are everyday ones, so they need a date too.
    if (startsWithDateWord(said) && WROTE.test(said.slice(4, -1)) && (/^(On|Am) /i.test(said) || /\d/.test(said))) return true;
    // Any other start, or a language not listed: only directly above quoted lines, with two signs of a mail header.
    if (!quoteFollows(lines, n + 1)) continue;
    const address = ADDRESS.test(said);
    const time = TIME.test(said.slice(0, -1));
    if (WROTE.test(said.slice(0, -1)) ? address || endsInWhen(said.slice(0, -1)) : address && (time || DATE.test(said))) return true;
  }
  return false;
}

/** Whether the next line with something on it, from `from` on, is a quoted one. */
function quoteFollows(lines: readonly string[], from: number): boolean {
  let n = from;
  while (n < from + 5 && lines[n] !== undefined && !lines[n].trim()) n++;
  return /^>/.test(lines[n] ?? "");
}

/** HTML as plain text, for replies that have no text part. */
export function stripHtml(html: string): string {
  const lines = withoutBlocks(html).replace(/<br\s*\/?>|<\/p>|<\/div>/gi, "\n");
  // A tag ends in ">", so none starts after the last one.
  const end = lines.lastIndexOf(">") + 1;
  const text = lines.slice(0, end).replace(/<[^>]+>/g, "") + lines.slice(end);
  return text.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}

/** The HTML without its scripts and styles, each from where it opens to the first closing tag of its name. One that is
 * never closed stays. */
function withoutBlocks(html: string): string {
  const opening = /<(script|style)/gi;
  const unclosed = new Set<string>();
  let out = "";
  let kept = 0;
  for (let open = opening.exec(html); open; open = opening.exec(html)) {
    const name = open[1].toLowerCase();
    if (unclosed.has(name)) continue;
    const closing = new RegExp(`</${name}>`, "gi");
    closing.lastIndex = opening.lastIndex;
    if (!closing.test(html)) {
      unclosed.add(name);
      continue;
    }
    out += html.slice(kept, open.index);
    kept = opening.lastIndex = closing.lastIndex;
  }
  return out + html.slice(kept);
}

const ENDINGS = " ,.!…";

/** A line as it is compared with a word list: lower case, single spaces, without the punctuation it ends in. */
export function plainLine(line: string): string {
  const s = line.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
  let end = s.length;
  while (end > 0 && ENDINGS.includes(s[end - 1])) end--;
  return s.slice(0, end);
}

/** One list of the reply words of these languages. */
export function replyWords(languages: readonly string[], list: keyof AnswerWords["byHand"]["reply"]): string[] {
  return wordsFor(languages).flatMap((l) => l.byHand.reply[list]);
}

/** The longest line taken for a greeting or for a mail app's line: anything longer is something the person wrote. */
const SHORT = 80;

/** Whether a line only greets: a greeting, at most four more words (a name) and no digit. */
export function isGreeting(line: string, languages: readonly string[]): boolean {
  if (line.length > SHORT || /\p{N}/u.test(line)) return false;
  const plain = plainLine(line);
  return replyWords(languages, "greetings").some((g) => {
    if (plain !== g && !plain.startsWith(`${g} `) && !plain.startsWith(`${g},`)) return false;
    return plain.slice(g.length).split(/[ ,]+/).filter(Boolean).length <= 4;
  });
}

/** Whether a line starts an email's signature: a closing, a mail app's "Sent from my …", or the sender's name alone. */
export function isSignature(line: string, languages: readonly string[], senderName?: string | null): boolean {
  if (line.length > SHORT) return false;
  const plain = plainLine(line);
  const full = plainLine(senderName ?? "");
  const names = full ? [full, full.split(" ")[0]] : [];
  if (names.includes(plain)) return true;
  // A closing alone, or followed by the sender's name ("Best regards, Anna").
  if (replyWords(languages, "closings").some((c) => plain === c || names.some((n) => plain === `${c} ${n}` || plain === `${c}, ${n}`))) return true;
  return isSentFrom(line);
}

/** Whether a line is a mail app's own "Sent from my …", in any language: it is in the language of the phone, not of the
 * Workspace. */
export function isSentFrom(line: string): boolean {
  // A real sentence that merely starts like the line ("Sent from my laptop: yes") has a digit or a colon.
  if (line.length > SHORT || /[\p{N}:]/u.test(line)) return false;
  const plain = plainLine(line);
  return replyWords(Object.keys(ANSWER_LANGUAGES), "sentFrom").some((pattern) => {
    const [before, after] = pattern.split("…").map((p) => p.trim());
    if (!plain.startsWith(`${before} `) || !plain.endsWith(after)) return false;
    // With no ending to the pattern, only the device's name may follow: at most three words.
    return after !== "" || plain.slice(before.length).split(" ").filter(Boolean).length <= 3;
  });
}

/** The longest note, in characters (spec 0064, "Untrusted input"). */
export const NOTE_CHARS = 1000;

/** A note from a reply: its words, and whether it was longer than a note may be and so was cut. */
export type ReplyNote = { text: string; cut: boolean };

// Control characters other than the line break, and characters that show nothing or change the direction text is shown
// in, which can make words read differently from what they say: soft hyphen, Arabic letter mark, Hangul fillers,
// Mongolian vowel separator, zero-width space, direction marks and controls, line and paragraph separators, the word
// joiner and invisible operators, the blank Braille pattern, the byte order mark and tag characters. The same as
// demo-text.ts; the zero-width non-joiner and joiner (U+200C, U+200D) stay, since words and emoji need them.
const HIDDEN = /(?!\n)[\p{Cc}\u00ad\u061c\u115f\u1160\u180e\u200b\u200e\u200f\u2028\u2029\u202a-\u202e\u2060-\u2069\u2800\u3164\ufeff\uffa0\u{e0000}-\u{e007f}]/gu;

// What a mail program or a company adds under a message, in the reply languages (en, de, fr, es, it, nl). Each pattern
// is anchored at the start of a line, so a sentence of the person's own that merely mentions such a word stays a note.
const FOOTERS: readonly RegExp[] = [
  // A ruler: a line of underscores, dashes or the like, as Outlook draws above the quoted message.
  /^[_\-=*~–—─━ ]{3,}$/,
  // Legal disclaimers.
  /^(confidentiality (notice|warning)|disclaimer|vertraulichkeitshinweis|avis de confidentialité|aviso de confidencialidad|aviso legal|avviso di riservatezza|vertrouwelijkheid)\s*(:|$)/,
  /^(this|the) (e-?mail|message|communication|transmission)\b.{0,160}\b(confidential|privileged|intended (only|solely|for))/,
  /^(the )?information (contained )?in this (e-?mail|message|communication)\b/,
  /^(diese|die) (e-?mail|nachricht|mail)\b.{0,160}\b(vertraulich|ausschlie(ß|ss)lich|bestimmt)/,
  /^der inhalt dieser (e-?mail|nachricht)\b/,
  /^(ce|cet|le) (message|courriel|e-?mail|mail)\b.{0,160}(confidentiel|destiné)/,
  /^(este|el) (mensaje|correo|e-?mail)\b.{0,160}(confidencial|dirigid|destinad)/,
  /^(questo|il presente|la presente) (messaggio|e-?mail|comunicazione)\b.{0,160}(riservat|confidenzial|destinat)/,
  /^(dit|deze) (e-?mail|bericht|e-?mailbericht)\b.{0,160}(vertrouwelijk|bestemd)/,
  // Imprint lines: register, VAT and the people who run the company.
  /^(registered (no|number|office|in [a-z]+)|company (registration )?(no|number|reg))\b.{0,80}(\d|:)/,
  /^(vat|ust\.?-?id(\.?-?nr)?|umsatzsteuer-?id\S*|tva|iva|p\. ?iva|partita iva|cif|btw|siren|siret|rcs|kvk)\.?( (no|number|reg|nr|id|intracom\S*))?\.?\s*(:\s*)?[a-z]{0,3}[ -]?\d[\d .-]{6,}/,
  /^(geschäftsführer(in)?|geschäftsführung|vorstand|aufsichtsrat(svorsitzende[r]?)?|sitz der gesellschaft|handelsregister|registergericht|managing directors?|directors?|gérant|administrateur|amministratore( delegato)?|administrador|bestuurders?)\s*:/,
  /^(amtsgericht\b.{0,60})?hr ?[ab] ?\d{2,}/,
  /^amtsgericht\b.{0,60}\bhr ?[ab]\b/,
  // Environment lines.
  /^(please )?(consider|think (of|about)) the environment\b|^(please )?think before (you )?print/,
  /^(bitte )?(denken sie|denk) an die umwelt\b|^bitte prüfen sie.{0,80}(ausdrucken|umwelt)/,
  /^(pensez à l['’]environnement|merci de penser à l['’]environnement|piensa en el medio ambiente|antes de imprimir|prima di stampare|rispetta l['’]ambiente|denk aan het milieu|denk aan het (milieu|klimaat) voor)/,
];

// Where the footer under a reply's words begins. A long sentence is often wrapped, so a line is read with the two after it.
function footerAt(lines: readonly string[]): number {
  const plain = lines.map((l) => l.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim().replace(/^[^\p{L}\p{N}_\-=*~–—─━]+/u, ""));
  return plain.findIndex((line, i) => {
    if (!line) return false;
    const read = [line, plain[i + 1], plain[i + 2]].filter(Boolean).join(" ").slice(0, 400);
    return FOOTERS.some((f, n) => f.test(n === 0 ? line : read));
  });
}

/** A reply's lines as a note: the footer under them (disclaimer, imprint, ruler) left out, hidden characters removed (a tab becomes a space), trimmed, cut at NOTE_CHARS
 * characters; null when nothing is left. */
export function noteFrom(lines: readonly string[]): ReplyNote | null {
  const split = lines.join("\n").split("\n");
  const end = footerAt(split);
  const all = [...(end < 0 ? split : split.slice(0, end)).join("\n").replace(/\t/g, " ").replace(HIDDEN, "").trim()];
  if (!all.length) return null;
  const cut = all.length > NOTE_CHARS;
  return { text: all.slice(0, NOTE_CHARS).join("").trimEnd(), cut };
}

/** The tags of a message that hide their content from the eye. */
const HIDING = /display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0(?![.\d])|opacity\s*:\s*0(?![.\d])|aria-hidden\s*=\s*["']?true|(?:^|\s)hidden(?=[\s=/]|$)/i;

/** A reply's HTML as plain text, in which everything quoted (from the first blockquote or quote container on) has each line
 * marked with "> ", as in a text part, so newText cuts it. Empty when any element is hidden: what the eye does not see
 * must not become the value. At most 100,000 characters are read, in one pass over the tags that never searches a stretch twice. */
export function replyHtmlText(html: string): string {
  const text = html.slice(0, 100_000);
  let cut = -1;
  let close = -1;
  for (let at = text.indexOf("<"); at >= 0; at = text.indexOf("<", at + 1)) {
    // The next ">" is found once and kept while later "<" lie before it, so no stretch is searched twice.
    if (close < at) {
      close = text.indexOf(">", at + 1);
      if (close < 0) break;
    }
    // A tag is at most 2,000 characters and starts with a letter; anything else is text.
    if (close - at > 2000 || !/[a-z]/i.test(text[at + 1] ?? "")) continue;
    const tag = text.slice(at + 1, close).toLowerCase();
    // The quote opens here: what follows is marked as quoted and never read, so Ziffr's own hidden wordmark in the
    // quoted Prompt is no reason to refuse; only the tags above the quote are checked.
    if (tag.startsWith("blockquote") || tag.includes("gmail_quote") || tag.includes("divrplyfwdmsg") || tag.includes("appendonsend") || /type\s*=\s*["']?cite/.test(tag)) {
      cut = at;
      break;
    }
    if (HIDING.test(tag)) return "";
    // A "<" inside this tag starts nothing.
    at = close;
  }
  if (cut < 0) return stripHtml(text);
  const quoted = stripHtml(text.slice(cut)).split(LINE_BREAK).map((l) => `> ${l}`).join("\n");
  return `${stripHtml(text.slice(0, cut))}\n${quoted}`;
}
