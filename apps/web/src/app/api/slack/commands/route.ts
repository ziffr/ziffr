// POST /api/slack/commands (spec 0112, ticket 4): Slack calls this when someone types the /workspace slash command, as
// a form (not JSON). Only signed by Slack (lib/slack-request.ts: the same signature check, five-minute window and size
// limit as events and button presses); the core settles who may see or switch what. It answers at once, as a message
// for the person alone; a request that is not /workspace, or not for this app, gets nothing shown.
import { MAX_SLACK_COMMAND_BYTES, receiveSlackCommand, slackCommandReply } from "@ziffr/core/slack-command";
import { signedSlackBody, slackAnswer } from "@/lib/slack-request";

/** Takes one /workspace command. */
export async function POST(req: Request) {
  const body = await signedSlackBody(req, MAX_SLACK_COMMAND_BYTES);
  if ("refuse" in body) return body.refuse;
  const answer = await receiveSlackCommand(new URLSearchParams(body.text));
  // Slack shows nothing for an empty 200; it never learns more than that.
  if (answer.outcome === "ignored") return slackAnswer(200);
  return slackAnswer(200, slackCommandReply(answer));
}
