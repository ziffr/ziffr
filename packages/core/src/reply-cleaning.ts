// Cleaning a text reply before and after it is read (spec 0064; GLOSSARY: Prompt, Answer Language): what of an email
// was written now, which lines are a greeting or a signature, and a note's words as they may be kept. Pure. The words
// are in the Answer Languages' word files, so a language is data.
import { wordsFor } from "./numbers/period-words";
import type { AnswerWords } from "./numbers/languages";

/** Characters that show nothing and so hide a number from its reader: zero-width space, left-to-right and right-to-left
 * marks, the word joiner, the byte order mark. A non-breaking space is a space. */
const INVISIBLE = /[\u200b\u200e\u200f\u2060\ufeff]/g;
/** Direction overrides and isolates: next to a digit they make a sender see another number than the one the text holds ("\u202e21" shows as 12). */
const DIRECTION = /[\u202a-\u202e\u2066-\u2069]/;
/** Ziffr's own words that a reply never holds: a Prompt, a refusal, a reply address. Text below a quote that has them is the quote, not a reply. */
const OWN_WORDS = /for example 12\.5|What was .{1,200} for |Reply with just the number|reply\+[A-Za-z0-9_-]{32}/i;

/** Whether a line opens a signature or says where the quoted message begins. */
function endsTheReply(line: string, next: string[]): boolean {
  return /^-- ?$/.test(line) || /^-{2,}\s*(Original Message|Ursprüngliche Nachricht)/i.test(line) || namesTheQuoted(line, next);
}

/** What the person wrote now: the text above the quoted message ("On … wrote:", "> …", "-----Original Message-----",
 * the German "Am … schrieb") and above a signature ("-- "), at most 5,000 characters. A message that begins with the
 * quoted one (an app that answers below it) has its words after the quoted block instead. */
export function newText(text: string): string {
  const whole = String(text).slice(0, 100_000);
  // A number with a direction override beside it may read differently to the sender: nothing is taken, so the person is asked.
  if (/\p{N}/u.test(whole) && DIRECTION.test(whole)) return "";
  const lines = whole.replace(INVISIBLE, "").replace(/\u00a0/g, " ").replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^>/.test(line) || endsTheReply(line, lines.slice(i + 1, i + 3)) || /^From: .+/i.test(line) && out.length > 0) break;
    out.push(line);
  }
  const above = out.join("\n").trim();
  if (above) return above.slice(0, 5000);
  // Nothing above the quote: the reply may stand below a real quoted block (">" lines), as in Thunderbird. Only the lines after
  // the block's last ">" line count; with no such block, or words of Ziffr's own below it, nothing is taken.
  let last = lines.length - 1;
  while (last >= 0 && !/^>/.test(lines[last])) last--;
  if (last < 0) return "";
  const below: string[] = [];
  for (let i = last + 1; i < lines.length; i++) {
    if (endsTheReply(lines[i], lines.slice(i + 1, i + 3)) || /^From: .+/i.test(lines[i])) break;
    below.push(lines[i]);
  }
  const reply = below.join("\n").trim();
  return OWN_WORDS.test(reply) ? "" : reply.slice(0, 5000);
}

/** Whether a line, or the line and the one or two after it (a mail app wraps a long one, "On Thu … <a@b>" and "wrote:"),
 * says whose message is quoted below: "On … wrote … :" or the German "Am … schrieb … :". */
function namesTheQuoted(line: string, next: string[] = []): boolean {
  if (!/^(On|Am) /i.test(line)) return false;
  return attribution(line) || attribution(`${line} ${next[0] ?? ""}`) || attribution(`${line} ${next[0] ?? ""} ${next[1] ?? ""}`);
}

function attribution(joined: string): boolean {
  const said = joined.trim();
  if (said.length > 300) return false;
  const before = said.slice(0, -1);
  // At least one character stands between the opening word and the verb.
  return said.endsWith(":") && !/[\u2028\u2029\n]/.test(before) && / (wrote|schrieb)\b/i.test(before.slice(4));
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
  return replyWords(languages, "sentFrom").some((pattern) => {
    const [before, after] = pattern.split("…").map((p) => p.trim());
    return plain.startsWith(`${before} `) && plain.endsWith(after);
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

/** A reply's lines as a note: hidden characters removed (a tab becomes a space), trimmed, cut at NOTE_CHARS
 * characters; null when nothing is left. */
export function noteFrom(lines: readonly string[]): ReplyNote | null {
  const all = [...lines.join("\n").replace(/\t/g, " ").replace(HIDDEN, "").trim()];
  if (!all.length) return null;
  const cut = all.length > NOTE_CHARS;
  return { text: all.slice(0, NOTE_CHARS).join("").trimEnd(), cut };
}

/** The tags of a message that hide their content from the eye. */
const HIDING = /display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0(?![.\d])|opacity\s*:\s*0(?![.\d])|aria-hidden\s*=\s*["']?true|(?:^|\s)hidden(?:\s|=|$)/i;

/** A reply's HTML as plain text, in which everything quoted (from the first blockquote or quote container on) has each line
 * marked with "> ", as in a text part, so newText cuts it. Empty when any element is hidden: what the eye does not see
 * must not become the value. At most 1 MiB is read. */
export function replyHtmlText(html: string): string {
  const html1 = html.slice(0, 1024 * 1024);
  const tags = html1.match(/<[a-z][^>]{0,2000}>/gi) ?? [];
  if (tags.some((t) => HIDING.test(t.slice(1)))) return "";
  const cut = html1.search(/<blockquote\b|<[a-z]+\b[^>]{0,2000}(?:gmail_quote|divRplyFwdMsg|type\s*=\s*["']?cite)/i);
  if (cut < 0) return stripHtml(html1);
  const quoted = stripHtml(html1.slice(cut)).split("\n").map((l) => `> ${l}`).join("\n");
  return `${stripHtml(html1.slice(0, cut))}\n${quoted}`;
}
