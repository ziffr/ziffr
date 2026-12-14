// POST /api/own-powerpoint/{id} (spec 0118, ticket 8; GLOSSARY: Filled Copy): the person's own PowerPoint filled for a
// period, made now by ee/own-powerpoint, which answers the uploader only and records the download.
// Security: only a form of this site may ask (the session cookie is SameSite=Lax as well), the request is read no further
// than a period needs, the answer is never cached and the file name holds nothing that could break out of its header.
// Answers as not found while the screens are switched off (lib/own-powerpoint-switch.ts).
import { downloadFilledCopy } from "@ziffr/ee-own-powerpoint";
import { workspaceYearStart } from "@ziffr/core/fiscal-year";
import { periodLabel } from "@ziffr/core/periods";
import type { Period } from "@ziffr/core/types";
import { forPeople } from "@/lib/action-result";
import { isDemo, sessionUser } from "@/lib/auth";
import { attachment } from "@/lib/attachment";
import { readBytesLimited } from "@/lib/limited-body";
import { periodOf } from "@/lib/own-powerpoint-period";
import { ownPowerpointOn } from "@/lib/own-powerpoint-switch";
import { currentActor } from "@/lib/viewer";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const say = (words: string, status: number) => new Response(words, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

/** Answers with the file as a download. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!ownPowerpointOn()) return new Response(null, { status: 404 });
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return say("Download the file from its page in Ziffr.", 403);
  if (!(await sessionUser()) || (await isDemo())) return say("Sign in to download the file.", 401);
  const actor = await currentActor();
  const body = await readBytesLimited(req, 200);
  if (!body) return say("Choose a period.", 413);
  const period = periodOf(new URLSearchParams(new TextDecoder().decode(body)).get("period"));
  try {
    const copy = await downloadFilledCopy(actor, (await params).id, period);
    // The core has accepted the period, so it has words.
    const words = periodLabel(period.start, period.span as Period, await workspaceYearStart(actor));
    return new Response(new Uint8Array(copy.file), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "content-disposition": attachment(`${copy.name.replace(/\.pptx$/i, "")} - ${words}.pptx`),
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (e) {
    const words = forPeople(e);
    if (words === null) console.error("A PowerPoint could not be filled:", e);
    return say(words ?? "The file could not be made. Try again.", words === null ? 500 : 400);
  }
}
