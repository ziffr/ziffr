// "Use this pack" (spec 0068; GLOSSARY: Pack): one Pack set up from its preview to done, one question per screen.
// Never in the demo. Only an Owner or Admin runs it; anyone else is told to ask one. A Marketplace Pack is fetched by
// the server and its signature checked; nothing is installed by opening this page. The browser gets what `startScreen`
// answers to this person (the Pack's words, the room as counts, the people of the Workspace by name, and the Preview of
// a Pack not installed yet), and the names of the Feeds and n8n templates a template download offers.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Forbidden, Refused } from "@ziffr/core/actor";
import { GITHUB_KIT, isGithubKitInstall } from "@ziffr/core/github-connect";
import { feedTemplates } from "@ziffr/core/feed-template-download";
import { feedChoices } from "@ziffr/core/feeds";
import { listAcceptedFlows } from "@ziffr/core/kit-flows";
import { marketplaceOn, MarketplaceUnavailable } from "@ziffr/core/marketplace";
import { isInstallationAdmin } from "@ziffr/core/installation-admins";
import { installationActor } from "@/lib/installation";
import { MarketplaceOff } from "@/app/settings/starter-kits/off";
import { startScreen } from "@ziffr/core/pack-start";
import { trialEnded } from "@ziffr/core/trials";
import { numberStyleOf } from "@ziffr/core/workspace-settings";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { AskAnOwner } from "../ask-owner";
import { draftKey } from "../draft";
import { packRefOf } from "../paths";
import { PackUnread } from "../unread";
import { UsePack } from "../use-pack";

export const metadata: Metadata = { title: "Use this Starter Kit" };

export default async function UsePackPage({ params }: { params: Promise<{ ref: string }> }) {
  if (await isDemo()) notFound();
  const segment = (await params).ref;
  const ref = packRefOf(segment);
  if (!ref) notFound();
  const actor = await currentActor();
  // An ended trial has only the screen that says so, which the app around Home draws.
  if (await trialEnded(actor.workspaceId)) redirect("/");
  if (actor.role !== "owner" && actor.role !== "admin") return <AskAnOwner />;
  // The GitHub repository Starter Kit has a page of its own (spec 0144).
  if (("included" in ref && ref.included === GITHUB_KIT) || ("marketplace" in ref && ref.marketplace === GITHUB_KIT) || ("install" in ref && (await isGithubKitInstall(actor, ref.install)))) redirect("/connect-github");
  // A Pack that is not here, or not of this Workspace, is not found; one the Marketplace cannot give says why.
  const screen = await startScreen(actor, ref).catch((e: unknown) => {
    if (e instanceof Forbidden) notFound();
    if (e instanceof MarketplaceUnavailable || e instanceof Refused) return e.message;
    throw e;
  });
  if (typeof screen === "string") {
    // While the connection is off a Marketplace Starter Kit cannot be fetched: say that, with the way back.
    if ("marketplace" in ref && !(await marketplaceOn())) {
      const runner = await installationActor();
      return (
        <div className="layout-reading space-y-4">
          <MarketplaceOff admin={runner ? await isInstallationAdmin(runner) : false} />
          <Link href="/settings/starter-kits" className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">Go to the Starter Kits page</Link>
        </div>
      );
    }
    return <PackUnread why={screen} />;
  }
  const { options, drawing, view } = screen;
  const [feeds, numberStyle, kitFlows] = await Promise.all([feedChoices(actor), numberStyleOf(actor.workspaceId), listAcceptedFlows(actor)]);
  return (
    <UsePack
      segment={segment}
      keep={draftKey(actor.personId, actor.workspaceId, options.pack.id)}
      data={{
        options, drawing, view, feeds, numberStyle, viewer: actor.personId,
        acceptedFlows: kitFlows.some((k) => k.packId === options.pack.id),
        templates: Object.fromEntries(feedTemplates().map((t) => [t.id, t.label])),
      }}
    />
  );
}
