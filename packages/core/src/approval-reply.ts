// Reading a reply to the one message that lists the values waiting for an Approver (GLOSSARY: Approval; spec 0080 ticket 16).
// Pure: rules read the words, no model guesses. The reply is untrusted, so anything not clearly one of the shapes below is
// "unclear", and one unclear line makes the whole reply change nothing.
import { isSentFrom } from "./reply-cleaning";

/** The longest note sent back with a value, as `sendBack` allows. */
export const SEND_BACK_NOTE_MAX = 1000;
/** The most lines a reply may hold: more is not read. */
const MAX_LINES = 120;

/** What a reply decides for one numbered line. */
export type LineDecision = { position: number } & ({ decision: "approve" } | { decision: "send_back"; note: string });

/** What a reply decides for each numbered line, or that it could not be read. */
export type ApprovalsReading = { kind: "all" } | { kind: "lines"; decisions: LineDecision[] } | { kind: "unclear"; why: "empty" | "long" | "line" | "number" | "note" };

const ALL = /^approve\s+all$/i;
// "1 approve", "1: approve", "2 send back: please check", "2. send back - check the refund". A number of one to three digits.
const LINE = /^(\d{1,3})\s*[:.)-]?\s*(approve|approved|send\s+back)\b\s*[:-]?\s*([\s\S]*)$/i;
const BARE = /^(approve|approved)$/i;
// Control and direction characters, which a reply never needs.
const HIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f‪-‮⁦-⁩]/g;

/** Reads a reply to a message that lists `count` lines. Quoted text, "Sent from" lines and blank lines are ignored; "approve
 * all" stands alone; every other line is "<number> approve" or "<number> send back: <note>" for a line that was listed, at most
 * once each. A lone "approve" counts only when exactly one line was listed. */
export function readApprovalsReply(reply: unknown, count: number): ApprovalsReading {
  if (typeof reply !== "string" || !Number.isInteger(count) || count < 1) return { kind: "unclear", why: "empty" };
  const lines = reply.replace(/\r\n?/g, "\n").split("\n").map((l) => l.replace(HIDDEN, "").trim());
  const words: string[] = [];
  for (const line of lines) {
    // The quoted message starts here: nothing below it is the person's.
    if (line.startsWith(">") || /^On .+wrote:?$/i.test(line) || /^-{2,}\s*(Original Message|Forwarded)/i.test(line)) break;
    if (!line || isSentFrom(line)) continue;
    words.push(line);
  }
  if (words.length === 0) return { kind: "unclear", why: "empty" };
  if (words.length > MAX_LINES) return { kind: "unclear", why: "long" };
  const plain = (s: string) => s.replace(/[.!\s]+$/, "").trim();
  if (words.length === 1 && ALL.test(plain(words[0]))) return { kind: "all" };
  if (words.length === 1 && count === 1 && BARE.test(plain(words[0]))) return { kind: "lines", decisions: [{ position: 1, decision: "approve" }] };
  const seen = new Set<number>();
  const decisions: LineDecision[] = [];
  for (const line of words) {
    const m = LINE.exec(line);
    if (!m) return { kind: "unclear", why: "line" };
    const position = Number(m[1]);
    if (position < 1 || position > count || seen.has(position)) return { kind: "unclear", why: "number" };
    seen.add(position);
    if (/^approve/i.test(m[2])) {
      // "1 approve but check it" is not an approval: anything after the word must be nothing at all.
      if (plain(m[3])) return { kind: "unclear", why: "line" };
      decisions.push({ position, decision: "approve" });
    } else {
      const note = m[3].trim();
      if (!note) return { kind: "unclear", why: "note" };
      if (note.length > SEND_BACK_NOTE_MAX) return { kind: "unclear", why: "long" };
      decisions.push({ position, decision: "send_back", note });
    }
  }
  return { kind: "lines", decisions };
}
