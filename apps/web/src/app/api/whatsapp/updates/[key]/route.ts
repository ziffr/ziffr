// GET and POST /api/whatsapp/updates/<key> (spec 0075, ticket 3): Meta's webhook for one Workspace's WhatsApp connection.
// The key in the address finds the connection; GET answers Meta's verification only with that connection's verify token,
// POST is taken only with a valid X-Hub-Signature-256 (checked in the core) and at most 3 MB, read up to the limit.
// Anything else gets a bare status: Meta and everyone else learn only that it arrived or that it did not.
import { readLimited } from "@/lib/limited-body";
import { receiveWhatsApp, whatsAppChallenge, WHATSAPP_BODY_BYTES } from "@ziffr/core/whatsapp-inbound";

const answer = (status: number, body: string | null = null) => new Response(body, { status, headers: { "cache-control": "no-store", ...(body ? { "content-type": "text/plain" } : {}) } });

/** Meta's verification: the challenge, only for this connection's verify token. */
export async function GET(req: Request, ctx: { params: Promise<{ key: string }> }) {
  const { key } = await ctx.params;
  const q = new URL(req.url).searchParams;
  const challenge = await whatsAppChallenge(key, { mode: q.get("hub.mode"), token: q.get("hub.verify_token"), challenge: q.get("hub.challenge") });
  if (challenge === "unknown") return answer(404);
  return challenge === null ? answer(403) : answer(200, challenge);
}

/** Takes one signed notification. */
export async function POST(req: Request, ctx: { params: Promise<{ key: string }> }) {
  const { key } = await ctx.params;
  // Read up to the limit (a large or endless body is never held whole); the signature is checked over exactly these bytes.
  const text = await readLimited(req, WHATSAPP_BODY_BYTES);
  if (text === null) return answer(413);
  return answer(await receiveWhatsApp(key, Buffer.from(text, "utf8"), req.headers.get("x-hub-signature-256")));
}
