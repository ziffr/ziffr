// The Adaptive Card a Teams Delivery is sent as (spec 0076, ticket #1510; GLOSSARY: Delivery, Connection). Pure.
// Security: a Delivery's words are somebody's own. Each line goes into a TextRun of a RichTextBlock, which Teams shows
// as written: no markdown, so no formatting and no link behind other words. The one link a card offers is the address
// Ziffr itself appended to the last line, and only when it leads to this Ziffr. A button names the Delivery and the
// action, nothing else; one under the answer to a value sent unasked (spec 0077) carries ids and a check of the words.
import { appendedLink } from "./mail-links";

/** What a card's buttons do, as Teams names it back to Ziffr. */
export const TEAMS_VERBS = { send: "ziffr_send", approve: "ziffr_approve", stop: "ziffr_stop" } as const;

/** What a button under the answer to a value sent unasked does, as Teams names it back to Ziffr. */
export const TEAMS_CAPTURE_VERB = "ziffr_capture";

/** The most characters of a Delivery's words a card shows; Teams refuses a message of about 28 KB. */
export const TEAMS_CARD_ROOM = 6000;

/** What a card is made from: the Delivery, its words as they leave, the field to answer in (if any), the buttons it
 * gets, and this Ziffr's own addresses. */
export type TeamsCardInput = {
  deliveryId: number;
  text: string;
  field: "number" | "text" | null;
  approve: boolean;
  stop: boolean;
  own: Parameters<typeof appendedLink>[1];
};

/** The message activity for one Delivery: a single Adaptive Card. */
export function teamsCardActivity(i: TeamsCardInput): Record<string, unknown> {
  const link = appendedLink(i.text, i.own);
  const end = i.text.trimEnd();
  const words = link ? end.slice(0, Math.max(end.lastIndexOf("\n"), 0)) : end;
  const shown = words.length > TEAMS_CARD_ROOM ? `${words.slice(0, TEAMS_CARD_ROOM)}…` : words;
  const field = i.field === null ? []
    : i.field === "number" ? [{ type: "Input.Number", id: "value", label: "Number" }]
    : [{ type: "Input.Text", id: "text", label: "Your answer", isMultiline: true, maxLength: 2000 }];
  const button = (title: string, verb: string, more: Record<string, string> = {}) => ({ type: "Action.Execute", title, verb, data: { delivery: i.deliveryId }, ...more });
  const actions = [
    ...(i.field ? [button("Send", TEAMS_VERBS.send)] : []),
    // Approving and stopping take nothing typed into the card.
    ...(i.approve ? [button("Approve", TEAMS_VERBS.approve, { associatedInputs: "none" })] : []),
    ...(i.stop ? [button("Stop these in Teams", TEAMS_VERBS.stop, { associatedInputs: "none" })] : []),
    ...(link ? [{ type: "Action.OpenUrl", title: "Open in Ziffr", url: link }] : []),
  ];
  return card([...lines(shown), ...field], actions);
}

/** A card as it is shown once it was answered: words only, with no field and no button left. */
export function teamsAnsweredCard(text: string): Record<string, unknown> {
  return card(lines(text.length > TEAMS_CARD_ROOM ? `${text.slice(0, TEAMS_CARD_ROOM)}…` : text), []);
}

/** The answer to a value sent unasked, with its buttons one below another: each in a set of its own, since Teams
 * hides the later actions of a long row. A button carries only what capture-chat.ts made for it. */
export function teamsCaptureCard(text: string, buttons: { label: string; data: string }[]): Record<string, unknown> {
  const button = (b: { label: string; data: string }) => ({ type: "ActionSet", actions: [{ type: "Action.Execute", title: b.label.slice(0, 80), verb: TEAMS_CAPTURE_VERB, data: { capture: b.data } }] });
  return card([...lines(text.slice(0, TEAMS_CARD_ROOM)), ...buttons.map(button)], []);
}

/** Words as a card shows them: a block of plain text for each line, never read as formatting. */
function lines(text: string) {
  return text.split("\n").filter((l) => l.trim()).map((l) => ({ type: "RichTextBlock", inlines: [{ type: "TextRun", text: l }] }));
}

/** The message that carries one card. */
function card(body: unknown[], actions: unknown[]): Record<string, unknown> {
  return {
    type: "message",
    // What the notification says: fixed words, so nothing of the Workspace's shows on a locked screen.
    summary: "A message from Ziffr",
    attachments: [{
      contentType: "application/vnd.microsoft.card.adaptive",
      content: { $schema: "http://adaptivecards.io/schemas/adaptive-card.json", type: "AdaptiveCard", version: "1.4", body, actions },
    }],
  };
}
