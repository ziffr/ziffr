// POST /api/email/ses-feedback (ticket #2945; GLOSSARY: Mail Block): Amazon SNS posts here what Amazon SES says about
// mail that bounced or was reported as spam. Open to anyone, so nothing counts until the message's signature, topic and
// age have been checked (@ziffr/core/ses-feedback). Without ZIFFR_SES_SNS_TOPIC_ARN it answers 404 like any path that
// does not exist. Answers carry a status only: nothing of a message is said back.
import { claimSesCall, handleSesCall, SES_FEEDBACK_MAX_BYTES, sesFeedbackTopic } from "@ziffr/core/ses-feedback";
import { networkAddress } from "@ziffr/core/sign-in-limits";
import { readLimited } from "@/lib/limited-body";

const answer = (status: number) => new Response(null, { status, headers: { "cache-control": "no-store" } });

/** Takes one message of the configured topic. */
export async function POST(req: Request) {
  try {
    const topic = await sesFeedbackTopic();
    if (!topic) return answer(404);
    if (!claimSesCall(networkAddress(req.headers))) return answer(429);
    const body = await readLimited(req, SES_FEEDBACK_MAX_BYTES);
    if (body === null) return answer(413);
    const result = await handleSesCall(body, topic);
    // SNS sends again after a 5xx or 429, and gives up after any other refusal.
    return answer(result === "ok" ? 200 : result === "refused" ? 403 : 503);
  } catch (e) {
    console.error("The mail feedback endpoint failed:", (e as Error)?.message);
    return answer(500);
  }
}
