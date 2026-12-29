"use client";
// What a Marketplace Starter Kit's page does (spec 0143; GLOSSARY: Starter Kit, Favourite Starter Kit): adds it, marks
// it a Favourite, and shows what the Workspace already has of it with the same actions as under Installed. The browser
// only names the kit and its version; the core checks who installs and every confirmation again.
import { ComingFlows, flowsMark, type Flow } from "@/app/kit-offers/flow-list";
import { KitTags } from "./kit-tags";
import { TrailName } from "@/components/page-trail";
import { cn } from "@/lib/utils";
import { PICTURE_GROUND } from "@/app/settings/starter-kits/pack-logo";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { MarketplaceListing } from "@ziffr/core/marketplace";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { PackCard } from "@ziffr/core/pack-after-card";
import type { PackPreview } from "@ziffr/core/packs";
import type { SolutionPreview } from "@ziffr/core/solutions";
import type { ShownTerms } from "@ziffr/core/kit-lock";
import { favouriteStarterKit, installFromTheMarketplace, installSolutionFromTheMarketplace } from "@/app/pack-actions";
import { fromPath, marketplaceSetUpPath, setsUp } from "@/app/use-pack/paths";
import { Button } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";
import { useAfterInstall } from "./after-install";
import { FavouriteHeart } from "./browse";
import { InstalledPanel, type ShownPack } from "./installed";
import { MarketplacePackView } from "./marketplace-pack";
import { ListedPicture } from "./marketplace-card";
import { PartnerContact } from "./partner-offer";
import { Publisher } from "./pack-logo";
import { ListingLink } from "./preview-view";
import { SolutionDialog } from "./solution-dialog";

type Props = {
  listing: MarketplaceListing;
  /** A kit's Preview, or a Starter Kit of several Workspaces. */
  read: { preview?: PackPreview; solution?: SolutionPreview };
  partner?: string; fromPartner?: boolean; terms?: ShownTerms; page?: string;
  /** The Workspace's installs of this kit. */
  installs: { pack: ShownPack; card: PackCard | null; updates: string[]; withdrawn: string | null; report: string | null }[];
  viewer: string; numberStyle: NumberStyle; practice: boolean;
  /** Whether it is the viewer's Favourite; null where they may have none. */
  favourite: boolean | null;
  /** The automation flows of the signed file, each with its report. */
  flows?: Flow[];
};

export function KitPage({ listing, read, partner, fromPartner, terms, page, installs, viewer, numberStyle, practice, favourite, flows }: Props) {
  const router = useRouter();
  const added = useAfterInstall();
  const [on, setOn] = useState(favourite === true);
  const [choosing, setChoosing] = useState(false);
  const [share, setShare] = useState(false);
  const toggle = async () => {
    const next = !on;
    setOn(next);
    try { unwrap(await favouriteStarterKit(listing.id, next)); }
    catch (e) { setOn(!next); toast.error("Not saved", { description: shown(e) }); }
  };
  const heart = favourite !== null && <FavouriteHeart name={listing.name} on={on} onToggle={() => void toggle()} />;
  const installed = installs.length > 0;
  const have = installed && (
    <ul aria-label="In this Workspace" className="space-y-3">
      {installs.map(({ pack, card, updates, withdrawn, report }) => (
        <InstalledPanel key={pack.id} pack={pack} manages card={card} includedUpdate={null} marketplaceUpdates={updates} withdrawn={withdrawn} report={report} viewer={viewer} practice={practice} />
      ))}
      {!!flows?.length && (
        <li className="rounded-md border border-border p-3 text-sm">
          This Starter Kit brought a flow for n8n. <a href="/kit-offers#flows-you-accepted" className="inline-flex min-h-11 items-center underline underline-offset-4 sm:min-h-8">Connect n8n under “Flows you accepted”</a>
        </li>
      )}
    </ul>
  );
  const { preview, solution } = read;
  if (preview) return (
    <>
    <TrailName name={listing.name} />
    <MarketplacePackView preview={preview} flows={flows} listing={listing} installed={installed} viewer={viewer} numberStyle={numberStyle} partner={partner} fromPartner={fromPartner} terms={terms} page={page} heart={heart} have={have}
      onTag={(tag) => router.push(`/settings/starter-kits?tag=${encodeURIComponent(tag)}`)}
      install={async ({ assistantTexts, shareContact, terms, flows: accepted }) => {
        // A kit that sets something up is installed by the guided set-up, at "Set it up", which is where the person
        // confirms what it asks. The preview has been seen here, so the flow opens at its first question.
        if (setsUp(preview.items.map((i) => i.kind))) return window.location.assign(fromPath(marketplaceSetUpPath(listing.id, listing.version), "preview"));
        added(unwrap(await installFromTheMarketplace(listing.id, listing.version, { assistantTexts, shareContact, terms, flows: accepted })), preview);
      }} />
    </>
  );
  // A Starter Kit of several Workspaces is chosen for in its own dialog.
  return (
    <div className="space-y-4 text-sm">
      <TrailName name={listing.name} />
      <ListedPicture path={listing.icon} alt="" className={cn("size-24 rounded-xl border border-border object-contain p-2", PICTURE_GROUND)} />
      <h1 className="text-2xl font-[650] tracking-tight">{listing.name}</h1>
      <p className="max-w-[62ch] text-base">{listing.description ?? listing.summary}</p>
      <KitTags tags={listing.tags} />
      <div className="flex flex-wrap items-center gap-2">
        {solution && <Button size="lg" className="h-12 px-7" onClick={() => setChoosing(true)}>Use this Starter Kit</Button>}
        {heart}
      </div>
      {have}
      {solution?.marketplace && <Publisher author={solution.author} logo={null} id={solution.marketplace.id} signed fromMarketplace reviewed={solution.marketplace.reviewed} />}
      {page && <p><ListingLink href={page}>Download the file on the Marketplace</ListingLink></p>}
      {solution && choosing && (
        <SolutionDialog preview={solution} onClose={() => setChoosing(false)}
          waiting={Boolean(partner && solution.terms) && !share}
          above={<>{partner && <PartnerContact partner={partner} required={Boolean(solution.terms)} checked={share} onChange={setShare} />}<ComingFlows flows={flows} /></>}
          onInstall={async (choices) => {
            const made = unwrap(await installSolutionFromTheMarketplace(listing.id, listing.version, { ...choices, shareContact: share ? partner : undefined, flows: flowsMark(flows) }));
            toast.success(`${made.workspaces.length} Workspaces created`, { description: made.workspaces.map((w) => w.name).join(", ") });
            setChoosing(false);
            router.refresh();
          }} />
      )}
    </div>
  );
}
