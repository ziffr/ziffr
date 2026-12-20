// The Microsoft Teams Connection (GLOSSARY: Connection; spec 0076): private messages from the Installation's Ziffr bot, as
// cards. Sent for real once a Workspace is connected to its organisation and the person's account is found
// (../teams-send.ts); this module only words the messages. The words are plain text: the card shows them without any
// formatting (../teams-card.ts), so nothing in a Workspace's words can become formatting or a hidden link.
import { headline, type Connector } from "./types";

/** How Ziffr reaches people in Microsoft Teams. */
export const teams: Connector = {
  id: "teams",
  label: "Teams",
  blurb: "Private messages from Ziffr's bot in Microsoft Teams, as cards.",
  capabilities: ["values", "reminders", "actions", "replies"],
  /** A person is reached by the Teams account found for them, not by a handle Ziffr keeps. */
  address: () => "Matched Teams account",
  sourceId: "teams",
  replyHint: "Answer on the card. A line “Correction: 1234” proposes a new value.",
  /** A Prompt as a card; the number typed into it is the value. */
  renderPrompt: (e) => ({
    subject: `Teams message to ${e.recipient.name}`,
    body: [e.question, `${e.metric}, ${e.period}`, e.answerHere ? "Type the number and press Send." : `Enter it in your form: ${e.formLink}`].join("\n"),
  }),
  /** A Delivery as a card. */
  render: (e) => ({
    subject: `Teams message to ${e.recipient.name}`,
    body: [
      `${headline(e)}.`,
      e.kind === "question" || e.kind === "task" ? `“${e.action.question}”` : e.text && e.kind !== "decision" ? `“${e.text}”` : "",
      e.correction ? `Proposed value: ${e.correction}` : "",
      e.repliesReturn === false ? `Answer it in Ziffr: ${e.link}` : `Open: ${e.link}`,
    ].filter(Boolean).join("\n"),
  }),
};
