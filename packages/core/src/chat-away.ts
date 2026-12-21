// The chat commands about one's own Away dates (GLOSSARY: Away, Stand-in; chat-away-words.ts reads them): show, set, clear
// and Undo, for Slack, Telegram and Teams. The person is whoever the chat app proves the sender to be; nothing in a
// message or a button names a person. The adapters call this before Quick add, so it works with Quick add off.
import type { Actor } from "./actor";
import { AwayRefused, clearMyAway, myAway, restoreMyAway, setMyAway, type AwayChange, type AwayRange } from "./away";
import { captureBarred, type CaptureChat, type CapturePress, type CaptureReply } from "./capture-chat";
import { takeCaptureTurn } from "./capture-limit";
import { readAwayMessage, type AwayAsk } from "./chat-away-words";
import { DEMO_WORKSPACE_ID } from "./team";
import { workspaceToday } from "./workspace-clock";

type Language = AwayAsk["language"];

const FORMAT = {
  en: new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
  de: new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
};
const written = (d: string, l: Language) => FORMAT[l].format(new Date(`${d}T00:00:00Z`));
const span = (r: { starts: string; ends: string }, l: Language) => {
  if (r.starts === r.ends) return `${l === "de" ? "am" : "on"} ${written(r.starts, l)}`;
  return l === "de" ? `von ${written(r.starts, l)} bis ${written(r.ends, l)}` : `from ${written(r.starts, l)} to ${written(r.ends, l)}`;
};

const EXAMPLES = { en: "Try /away 24 Dec to 2 Jan, /away until Friday or /away tomorrow. /back clears it.", de: "Zum Beispiel: /away 24.12. bis 2.1., /away bis Freitag oder /away morgen. /back löscht es." };
const plain = (text: string): CaptureReply[] => [{ text, buttons: [] }];

/** At most this many Metric names in an answer. */
const NAMED = 5;
function meaning(change: AwayChange, l: Language): string {
  const over = change.uncovered.length - NAMED;
  const names = change.uncovered.slice(0, NAMED).join(", ") + (over > 0 ? (l === "de" ? ` und ${over} weitere` : ` and ${over} more`) : "");
  const parts = [
    change.covered ? (l === "de" ? "Solange wird deine Vertretung (Stand-in) gefragt." : "Your Stand-in is asked meanwhile.") : "",
    change.uncovered.length ? (l === "de" ? `Ohne Vertretung, du wirst also weiter gefragt: ${names}.` : `No Stand-in, so you are still asked: ${names}.`) : "",
  ];
  return parts.filter(Boolean).join(" ");
}

// A button carries only the two ranges, as packed days; "0" is no range.
const pack = (r: AwayRange) => (r ? `${r.starts.replaceAll("-", "")}-${r.ends.replaceAll("-", "")}` : "0");
const undoButton = (change: AwayChange, l: Language) => ({ label: l === "de" ? "Rückgängig" : "Undo", data: `w:${pack(change.away)}:${pack(change.previous)}${l === "de" ? ":de" : ""}` });

async function answer(actor: Actor, ask: AwayAsk): Promise<CaptureReply[]> {
  const l = ask.language;
  if (ask.kind === "unclear") return plain(l === "de" ? `Die Daten habe ich nicht verstanden, nichts wurde geändert. ${EXAMPLES.de}` : `I could not read those dates, so nothing changed. ${EXAMPLES.en}`);
  if (ask.kind === "past") return plain(l === "de" ? `Diese Daten sind vorbei, nichts wurde geändert. ${EXAMPLES.de}` : `Those dates are past, so nothing changed. ${EXAMPLES.en}`);
  if (ask.kind === "show") {
    const away = await myAway(actor);
    if (away && away.ends >= (await workspaceToday(actor.workspaceId))) return plain(l === "de" ? `Du bist ${span(away, l)} abwesend. /back löscht es.` : `You are away ${span(away, l)}. /back clears it.`);
    return plain(l === "de" ? `Es ist keine Abwesenheit eingetragen. ${EXAMPLES.de}` : `No Away dates are set. ${EXAMPLES.en}`);
  }
  if (ask.kind === "clear") {
    const change = await clearMyAway(actor);
    if (!change.previous) return plain(l === "de" ? "Es ist keine Abwesenheit eingetragen, nichts wurde geändert." : "No Away dates are set, so nothing changed.");
    const text = l === "de" ? `Abwesenheit gelöscht (sie war ${span(change.previous, l)}). Du wirst wieder selbst gefragt.` : `Away is cleared (it was ${span(change.previous, l)}). You are asked for your values yourself again.`;
    return [{ text, buttons: [undoButton(change, l)] }];
  }
  try {
    const change = await setMyAway(actor, ask.starts, ask.ends);
    const said = l === "de" ? `Du bist ${span(ask, l)} abwesend.` : `You are away ${span(ask, l)}.`;
    return [{ text: [said, meaning(change, l)].filter(Boolean).join(" "), buttons: [undoButton(change, l)] }];
  } catch (e) {
    if (e instanceof AwayRefused) return plain(e.message);
    throw e;
  }
}

/** A sender's own message about their Away, or null where it is something else (or the senders are not one person, or only
 * the demo). Takes the first of their Workspaces where an answer may go; Away is one for the person, the Workspace only
 * decides the time zone, the Stand-ins named and the Audit Log. `replies` is null where nothing may be said. */
export async function awayAmong(senders: readonly Actor[], chat: CaptureChat, destination: string, text: string): Promise<{ actor: Actor; replies: CaptureReply[] | null } | null> {
  // Read once with any day first: whether this is about Away at all does not depend on the day, so other messages cost nothing.
  if (!readAwayMessage(text, "2000-01-01")) return null;
  const mine = senders.filter((a) => a.workspaceId !== DEMO_WORKSPACE_ID);
  if (!mine.length || new Set(mine.map((a) => a.personId)).size !== 1) return null;
  for (const actor of mine) {
    if (await captureBarred(actor, chat, destination)) continue;
    const ask = readAwayMessage(text, await workspaceToday(actor.workspaceId));
    if (!ask) return null;
    if (!(await takeCaptureTurn(actor, chat))) return { actor, replies: null };
    const replies = await answer(actor, ask);
    // Slack keeps "/away" for its own status and never sends it on, so there the answer names the /ziffr forms.
    return { actor, replies: chat === "slack" ? replies.map((r) => ({ ...r, text: r.text.replace(/\/(away|back)\b/g, "/ziffr $1") })) : replies };
  }
  return { actor: mine[0], replies: null };
}

/** The Undo button of an Away change, taken for the person who pressed it: it changes only their own dates, and only while
 * they are still what that change made. */
export async function pressAway(actor: Actor, press: Extract<CapturePress, { kind: "away" }>): Promise<{ outcome: "undone"; said: string } | { outcome: "refused"; notice: string }> {
  const l = press.language;
  const change = await restoreMyAway(actor, press.now, press.before);
  if (!change) return { outcome: "refused", notice: l === "de" ? "Deine Abwesenheit wurde seitdem geändert, nichts wurde rückgängig gemacht." : "Your Away dates changed since, so nothing was undone." };
  if (change.away) return { outcome: "undone", said: l === "de" ? `Zurückgesetzt: du bist ${span(change.away, l)} abwesend.` : `Undone: you are away ${span(change.away, l)}.` };
  return { outcome: "undone", said: l === "de" ? "Rückgängig gemacht: es ist keine Abwesenheit eingetragen." : "Undone: no Away dates are set." };
}
