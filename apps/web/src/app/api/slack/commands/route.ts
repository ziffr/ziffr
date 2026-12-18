// POST /api/slack/commands (spec 0112, ticket 4): Slack calls this when someone types the /workspace or /ziffr slash command, as
// a form (not JSON). Only signed by Slack (lib/slack-request.ts: the same signature check, five-minute window and size
// limit as events and button presses); the core settles who may see or switch what. It answers at once, as a message
// for the person alone; /ziffr is answered as a message after this reply (spec 0119); a request that is neither, or not for this app, gets nothing shown.
import { after } from "next/server";
import { MAX_SLACK_COMMAND_BYTES, receiveSlackCommand, slackCommandReply } from "@ziffr/core/slack-command";
import { signedSlackBody, slackAnswer } from "@/lib/slack-request";

/** Takes one /workspace command. */
export async function POST(req: Request) {
  const body = await signedSlackBody(req, MAX_SLACK_COMMAND_BYTES);
  if ("refuse" in body) return body.refuse;
  const answer = await receiveSlackCommand(new URLSearchParams(body.text), { later: (work) => after(work) });
  // Slack shows nothing for an empty 200; it never learns more than that.
  if (answer.outcome === "ignored" || answer.outcome === "queued") return slackAnswer(200);
  return slackAnswer(200, slackCommandReply(answer));
}
