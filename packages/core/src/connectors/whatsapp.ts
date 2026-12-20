// The WhatsApp Connection (GLOSSARY: Connection): short messages from a Workspace's own WhatsApp number; answers come back. Sent for
// real (../whatsapp-send.ts) where the Workspace connected its Meta account, else played in the Outbox. This module only words
// the messages, with the wording Telegram gets: plain text, nothing in a Workspace's words becomes formatting.
import { approvalQuestionForWeb } from "../approval-question";
import { headline, type Connector } from "./types";

/** How Ziffr reaches people by WhatsApp, and how their answers come back. */
export const whatsapp: Connector = {
  id: "whatsapp",
  label: "WhatsApp",
  sourceId: "whatsapp",
  blurb: "Short messages from your own WhatsApp number; answers come back.",
  capabilities: ["reminders", "actions", "replies"],
  /** Their phone number, if the workspace has one. */
  address: (p) => p.phone ?? "no number",
  replyHint: "Answer in the chat. A line “Correction: 1234” proposes a new value.",
  /** A Prompt as a chat message; the link stays in it, because outside the 24-hour chat window a template carries it. */
  renderPrompt: (e) => ({
    subject: `Message to ${e.recipient.name}`,
    body: [e.question, `${e.metric}, ${e.period}`, e.formLink ? `Enter it here: ${e.formLink}` : "Reply here with the number."].join("\n"),
  }),
  /** A Delivery as a chat message. WhatsApp never decides an Approval and refuses a reply about one (../whatsapp-reply.ts), so
   * such a message invites none. Only these words change: the stored question keeps its chat instructions for the other ways. */
  render: (e) => ({
    subject: `Message to ${e.recipient.name}`,
    body: [
      `${headline(e)}.`,
      e.kind === "question" || e.kind === "task" ? `“${e.approval ? approvalQuestionForWeb(e.action.question) : e.action.question}”` : e.text && e.kind !== "decision" ? `“${e.text}”` : "",
      e.correction ? `Proposed value: ${e.correction}` : "",
      e.approval === "decide" ? `Approve or send back in Ziffr: ${e.link}`
        : e.approval || e.repliesReturn === false ? `Answer in Ziffr: ${e.link}` : `Reply here, or open: ${e.link}`,
    ].filter(Boolean).join("\n"),
  }),
};
