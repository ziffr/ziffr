// GET /api/slack/oauth (spec 0007, ticket #101): Slack sends the Owner or Admin back here after "Add to Slack". It
// needs their session, like any page; the core takes the code only with the one-time state it made for that very
// person and workspace.
// The person lands on the Connectors page with the outcome's name, never Slack's own words.
import { finishSlackInstallNamed } from "@ziffr/core/slack-connection";
import { currentActor } from "@/lib/viewer";

/** Finishes "Add to Slack". */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const site = String(process.env.ZIFFR_SITE_URL ?? url.origin).replace(/\/+$/, "");
  // `holder` is set only when the core found the person to be a member of that Workspace; the page checks it again.
  const back = (outcome: string, holder?: string) => Response.redirect(`${site}/connectors/apps/slack?slack=${encodeURIComponent(outcome)}${holder ? `&holder=${encodeURIComponent(holder)}` : ""}`, 303);
  // The person said no at Slack: nothing to take.
  if (url.searchParams.get("error")) return back("cancelled");
  const actor = await currentActor();
  let outcome: string;
  let holder: string | undefined;
  try {
    const r = await finishSlackInstallNamed(actor, { code: url.searchParams.get("code") ?? "", state: url.searchParams.get("state") ?? "" });
    outcome = r.outcome;
    holder = r.holder?.id;
  } catch {
    outcome = "refused";
  }
  return back(outcome, holder);
}
