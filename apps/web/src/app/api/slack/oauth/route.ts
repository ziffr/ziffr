// GET /api/slack/oauth (spec 0007, ticket #101): Slack sends the Owner or Admin back here after "Add to Slack". It
// needs their session, like any page; the core takes the code only with the one-time state it made for that very
// person and workspace.
// The person lands on the Connections page with the outcome's name, never Slack's own words.
import { finishSlackInstallNamed } from "@ziffr/core/slack-connection";
import { SLACK_HOLDER_COOKIE } from "@/lib/slack-holder-cookie";
import { currentActor } from "@/lib/viewer";

/** Finishes "Add to Slack". */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const site = String(process.env.ZIFFR_SITE_URL ?? url.origin).replace(/\/+$/, "");
  // Who holds the Slack workspace is what the core returned for this request, handed to the page in a short-lived cookie
  // that only this server sets: a link typed or sent by someone else carries none, so it can name nothing.
  const back = (outcome: string, holder?: string) => {
    const res = Response.redirect(`${site}/connectors/apps/slack?slack=${encodeURIComponent(outcome)}`, 303);
    const headers = new Headers(res.headers);
    if (holder) headers.append("set-cookie", `${SLACK_HOLDER_COOKIE}=${encodeURIComponent(holder)}; Path=/connectors/apps/slack; Max-Age=120; HttpOnly; SameSite=Lax${site.startsWith("https:") ? "; Secure" : ""}`);
    return new Response(null, { status: 303, headers });
  };
  // The person said no at Slack: nothing to take.
  if (url.searchParams.get("error")) return back("cancelled");
  const actor = await currentActor();
  let outcome: string;
  let holder: string | undefined;
  try {
    const r = await finishSlackInstallNamed(actor, { code: url.searchParams.get("code") ?? "", state: url.searchParams.get("state") ?? "" });
    outcome = r.outcome;
    holder = r.holder ? JSON.stringify({ w: r.holder.id }) : r.organisation ? JSON.stringify({ o: r.organisation.id }) : undefined;
  } catch {
    outcome = "refused";
  }
  return back(outcome, holder);
}
