// POST /api/teams/messages (spec 0076, ticket #1507; GLOSSARY: Connection): where Microsoft's Bot Connection sends the
// Teams bot's activities. While Teams is off there is nothing here (404). The token is checked before the body is
// read (403), the body is read up to 256 KB (413), and each activity is claimed once in the core: a repeat is
// answered like the first and does nothing. Nothing of any Workspace is ever in an answer: a card's button gets the
// same fixed words whatever came of it.
import { teamsOn } from "@ziffr/core/teams-api";
import { isTeamsCardAction, MAX_TEAMS_BYTES, receiveTeamsActivity, TEAMS_INVOKE_ANSWER, teamsRequestToken } from "@ziffr/core/teams-inbound";
import { readLimited } from "@/lib/limited-body";

/** An answer with a status alone, never cached. */
const answer = (status: number) => new Response(null, { status, headers: { "cache-control": "no-store" } });

/** Takes one activity. */
export async function POST(req: Request) {
  if (!(await teamsOn())) return answer(404);
  const signed = await teamsRequestToken(req.headers.get("authorization"));
  if (!signed) return answer(403);
  const text = await readLimited(req, MAX_TEAMS_BYTES);
  if (text === null) return answer(413);
  let activity: unknown;
  try {
    activity = JSON.parse(text);
  } catch {
    return answer(400);
  }
  const { outcome } = await receiveTeamsActivity(signed, activity);
  if (outcome === "refused" || outcome === "invalid") return answer(outcome === "refused" ? 403 : 400);
  return isTeamsCardAction(activity) ? Response.json(TEAMS_INVOKE_ANSWER, { headers: { "cache-control": "no-store" } }) : answer(200);
}
