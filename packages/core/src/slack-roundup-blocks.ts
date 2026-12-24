// The Round-up as Slack blocks (GLOSSARY: Round-up, Ask Ziffr): a header, one section for each group with a line for
// each item, dividers and a context line. Built from the same Roundup data as `roundupText`, which stays the plain text
// of every other chat app and Slack's fallback.
// Safety: sections are mrkdwn so lines can hold bullets, but no dynamic word enters one as it is: `safe` escapes & < >
// (so nothing mentions anyone or links), takes out the characters that format (* _ ~ `), and folds line breaks. The
// only address in a message is the Workspace's own site, in the context line as plain text. Slack's limits are kept:
// 50 blocks, 3000 characters in a section, 150 in a header.
import type { Roundup } from "./roundup";
import { slackEscape } from "./connectors/slack";
import { withoutAddresses } from "./file-text";

type Language = "en" | "de";
/** One Slack block, as the API takes it. */
export type SlackBlock = Record<string, unknown>;

const say = (language: Language, en: string, de: string) => (language === "de" ? de : en);
const SECTION_ROOM = 3000;
const HEADER_ROOM = 150;
const BLOCKS_ROOM = 50;
const ARROW = { up: "▲", down: "▼", same: "▬" } as const;

/** A word from outside as mrkdwn text that does nothing: escaped, without formatting marks, on one line. */
export const safe = (s: string): string =>
  slackEscape(withoutAddresses(String(s).replace(/[*_~`]/g, "").replace(/\s+/g, " ").trim())).replace(/:(?=[a-z0-9_+-]+:)/gi, ":\u200b");

/** At most `room` whole characters (not UTF-16 units), never ending inside an &amp;-style escape. */
export function cut(s: string, room: number): string {
  const chars = [...s];
  if (chars.length <= room) return s;
  let out = chars.slice(0, room).join("");
  const amp = out.lastIndexOf("&");
  if (amp >= 0 && !out.includes(";", amp)) out = out.slice(0, amp);
  return out;
}

// verbatim: Slack then links nothing by itself (bare addresses, #channels, @names stay words).
// Lines are dropped whole when the room runs out; a single line longer than the room is cut on whole characters.
const section = (lines: string[]): SlackBlock => {
  const kept: string[] = [];
  let used = 0;
  for (const line of lines) {
    const add = [...line].length + (kept.length ? 1 : 0);
    if (used + add > SECTION_ROOM) {
      if (!kept.length) kept.push(cut(line, SECTION_ROOM));
      break;
    }
    kept.push(line);
    used += add;
  }
  return { type: "section", text: { type: "mrkdwn", text: kept.join("\n"), verbatim: true } };
};

/** The Round-up as blocks, without the Open in Ziffr button (the sender adds the buttons). */
export function roundupBlocks(r: Roundup, language: Language, site: string): SlackBlock[] {
  const groups: string[][] = [];
  if (r.moved.items.length) {
    const lines = [`*${say(language, "Moved", "Bewegt")}*`];
    for (const m of r.moved.items) {
      const way = m.way === "good" ? say(language, "the good way", "in die gute Richtung") : m.way === "wrong" ? say(language, "the wrong way", "in die falsche Richtung") : "";
      const change = m.changeText ? `${ARROW[m.direction]} ${safe(m.changeText)}${way ? ` (${way})` : ""}` : "";
      const att = m.attainment === null ? "" : say(language, `${Math.round(m.attainment)} % of Target`, `${Math.round(m.attainment)} % vom Ziel`);
      lines.push(`• ${[safe(m.name), safe(m.valueText), change, att].filter(Boolean).join("  ")}`);
    }
    if (r.moved.more) lines.push(say(language, `and ${r.moved.more} more`, `und ${r.moved.more} weitere`));
    groups.push(lines);
  }
  if (r.missing.count) {
    const lines = [`*${say(language, `Missing a value: ${r.missing.count}`, `Es fehlt ein Wert: ${r.missing.count}`)}*`];
    for (const m of r.missing.items) lines.push(`• ${safe(m.name)}`);
    if (r.missing.more) lines.push(say(language, "and more", "und mehr"));
    groups.push(lines);
  }
  if (r.unusual.items.length) {
    const lines = [`*${say(language, "Unusual", "Auffällig")}*`];
    for (const u of r.unusual.items) lines.push(`• ${[safe(u.name), safe(u.valueText), u.reasons[0] ? safe(u.reasons[0]) : ""].filter(Boolean).join("  ")}`);
    if (r.unusual.more) lines.push(say(language, `and ${r.unusual.more} more`, `und ${r.unusual.more} weitere`));
    groups.push(lines);
  }
  const headsUps = r.headsUps.items.filter((h) => h.sentence);
  if (headsUps.length) groups.push([`*${say(language, "Heads-ups", "Hinweise")}*`, ...headsUps.map((h) => `• ${safe(h.sentence ?? "")}`)]);
  const takeaways = r.takeaways.items.filter((t) => t.sentence);
  if (takeaways.length) groups.push([`*${say(language, "Takeaways", "Erkenntnisse")}*`, ...takeaways.map((t) => `• ${safe(t.sentence ?? "")}`)]);
  if (!groups.length) groups.push([say(language, "Nothing moved and nothing is missing.", "Nichts hat sich bewegt und nichts fehlt.")]);

  const window = r.window === "week" ? say(language, " (this week)", " (diese Woche)") : r.window === "month" ? say(language, " (this month)", " (dieser Monat)") : "";
  const title = `${say(language, "Round-up", "Rückblick")}${r.workspace ? `, ${r.workspace}` : ""}${window}`;
  const blocks: SlackBlock[] = [{ type: "header", text: { type: "plain_text", text: cut(title, HEADER_ROOM), emoji: false } }];
  groups.forEach((g, i) => {
    if (i) blocks.push({ type: "divider" });
    blocks.push(section(g));
  });
  blocks.push({ type: "context", elements: [{ type: "plain_text", text: cut(`${say(language, "More in Ziffr", "Mehr in Ziffr")}: ${site}${r.links.front}`, 300), emoji: false }] });
  return blocks.slice(0, BLOCKS_ROOM - 1);
}
