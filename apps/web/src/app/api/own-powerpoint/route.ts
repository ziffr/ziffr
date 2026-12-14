// POST /api/own-powerpoint (spec 0118, ticket 7; GLOSSARY: Fill Spot): takes one PowerPoint of the person's own as the raw
// body and keeps it through ee/own-powerpoint, which decides who may and checks the file itself.
// Security: the body is read only when ee/own-powerpoint asks for it, after the person, their plan and the limits have
// passed. The upload is untrusted and is read no further than the size limit, within a time limit. A page of another site cannot send this
// request: it carries a header that makes a cross-site request ask first, and the session cookie is SameSite=Lax.
// With the header x-ziffr-replace holding a file's id, the body is that file's new version (ticket 9).
// Answers as not found while the screens are switched off (lib/own-powerpoint-switch.ts).
import { OWN_POWERPOINT_LIMITS, replaceOwnPowerpoint, uploadOwnPowerpoint } from "@ziffr/ee-own-powerpoint";
import { forPeople } from "@/lib/action-result";
import { isDemo, sessionUser } from "@/lib/auth";
import { BodyTooSlow, readBytesLimited } from "@/lib/limited-body";
import { ownPowerpointOn } from "@/lib/own-powerpoint-switch";
import { currentActor } from "@/lib/viewer";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** How long a whole body may take to arrive: one of the few places for receiving is held while it does. */
const BODY_MILLISECONDS = 60_000;

const say = (error: string, status: number) => Response.json({ error }, { status, headers: { "cache-control": "no-store" } });

/** The file name as sent, percent-encoded in a header; empty when it cannot be read, which the core refuses. */
function fileName(header: string | null): string {
  try {
    return decodeURIComponent(header ?? "").slice(0, 1000);
  } catch {
    return "";
  }
}

/** Keeps the file and answers with its id, and for a new version with what became of the choices. */
export async function POST(req: Request) {
  if (!ownPowerpointOn()) return new Response(null, { status: 404 });
  if (req.headers.get("x-ziffr-upload") !== "1") return say("Send the file as the body of the request.", 400);
  if (!(await sessionUser()) || (await isDemo())) return say("Sign in to upload a file.", 401);
  const actor = await currentActor();
  let refused: { words: string; status: number } | undefined;
  const upload = async () => {
    const bytes = await readBytesLimited(req, OWN_POWERPOINT_LIMITS.bytes, BODY_MILLISECONDS).catch((e: unknown) => {
      if (e instanceof BodyTooSlow) refused = { words: "The upload took too long. Try again.", status: 408 };
      throw e;
    });
    if (!bytes) {
      refused = { words: "The file is larger than 10 MB, which is the most Ziffr takes.", status: 413 };
      throw new Error(refused.words);
    }
    return { name: fileName(req.headers.get("x-ziffr-name")), bytes };
  };
  const replaced = req.headers.get("x-ziffr-replace");
  try {
    const answer = replaced === null
      ? { id: await uploadOwnPowerpoint(actor, upload) }
      : { id: replaced, report: await replaceOwnPowerpoint(actor, replaced, upload) };
    return Response.json(answer, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (refused) return say(refused.words, refused.status);
    const words = forPeople(e);
    if (words === null) console.error("A PowerPoint could not be kept:", e);
    return say(words ?? "The file could not be kept. Try again.", words === null ? 500 : 400);
  }
}
