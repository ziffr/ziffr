"use client";
// An installed Starter Kit as a card (specs 0072 and 0143; GLOSSARY: Starter Kit, Marketplace), shaped like the
// Marketplace's (marketplace-card.tsx): picture or logo, name, publisher and mark, one line, its state and one main
// action. The card leads to the kit's own page, which holds
// everything else. The mark and the logo are decided by where Ziffr got the kit (`about.author`, `packVoucher`), never
// by what a file says about itself.
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { packVoucher } from "@ziffr/core/pack-voucher";
import type { MarketplaceListing } from "@ziffr/core/marketplace";
import type { PackCard } from "@ziffr/core/pack-after-card";
import type { InstalledSolution } from "@ziffr/core/solutions";
import { CONNECT_GITHUB, GITHUB_KIT_ID, setsUp } from "@/app/use-pack/paths";
import { PackGuideButton } from "@/components/pack-guide-help";
import { buttonVariants } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";
import { cn } from "@/lib/utils";
import { waysOf } from "./after-set-up";
import type { ShownPack } from "./installed";
import { CardCover, cardShot, CardTitle, InstalledMark, NoShot, PublisherName } from "./marketplace-card";
import { KIT_CARD } from "./card-shape";
import { KitTags } from "./kit-tags";
import { PICTURE_GROUND } from "./pack-logo";

/** Where an installed kit's own page is. */
const installedKitPath = (installId: number) => `/settings/starter-kits/installed/${installId}`;

// Above the card's stretched link, so that it can be pressed.
const ACTION = "relative z-20 h-auto min-h-11 max-w-full self-start px-0 whitespace-normal";

type Props = {
  pack: ShownPack;
  manages: boolean;
  card: PackCard | null;
  /** A newer version waits. */
  update: boolean;
  withdrawn: boolean;
  /** The Marketplace's listing, only for a kit that came from there. */
  listing?: MarketplaceListing;
  heart?: React.ReactNode;
};

// Null where the kit may show no picture of its own: the card then shows the package icon.
function installedLogo(p: ShownPack) {
  const voucher = packVoucher({ id: p.packId, author: p.author, signed: p.signed, fromMarketplace: p.source === "marketplace", hasLogo: p.logo !== null, included: p.source === "included", reviewed: p.reviewed });
  if (voucher.picture === "ziffr") return <Wordmark markOnly className="size-16" />;
  // eslint-disable-next-line @next/next/no-img-element
  return voucher.picture === "file" ? <img src={p.logo!} alt="" className={cn("size-20 rounded-lg border border-border object-contain p-2", PICTURE_GROUND)} referrerPolicy="no-referrer" decoding="async" /> : null;
}

/** What stands in the screenshots' place on the page of a kit that has no listing. */
export function InstalledNoShot({ pack }: { pack: ShownPack }) {
  return <NoShot logo={installedLogo(pack)} className="aspect-[8/5] h-[200px] max-w-full rounded-xl border border-border sm:h-[300px]" />;
}

/** One installed Starter Kit as a card. */
export function InstalledCard({ pack: p, manages, card, update, withdrawn, listing, heart }: Props) {
  const main = manages ? waysOf(p.id, setsUp(p.added.map((a) => a.kind)), card)[0] : undefined;
  const unchecked = p.source === "upload" && !p.signed;
  return (
    <li className={KIT_CARD}>
      <CardCover shot={listing && cardShot(listing)?.path} logo={installedLogo(p)} />
      <CardTitle name={p.name} href={installedKitPath(p.id)} heart={heart} />
      <p className="mt-0.5 text-[0.8125rem] text-muted-foreground [overflow-wrap:anywhere]">
        {unchecked ? `by ${p.author}` : <PublisherName listing={{ author: p.author }} kit={p.about} />}
      </p>
      <p className="mt-1 truncate text-[0.8125rem] text-muted-foreground">{p.summary}</p>
      {/* A known listing wins even with no tags: the Marketplace may have removed one. */}
      <KitTags tags={listing ? listing.tags : p.tags} className="mt-1.5" />
      {unchecked && <p className="mt-1 text-xs">Uploaded file, not checked by the Marketplace</p>}
      {withdrawn && <p className="mt-1 flex items-center gap-1.5 text-xs"><TriangleAlert aria-hidden className="size-3.5 shrink-0" />Withdrawn from the Marketplace</p>}
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <InstalledMark />
        <span className="fig text-xs text-muted-foreground">version {p.version}</span>
        {update && <span className="rounded-full bg-muted px-2 py-0.5 text-xs">Update available</span>}
      </div>
      {/* A plain link: the screens are drawn without the app around them, so each is loaded anew. */}
      {manages && p.packId === GITHUB_KIT_ID ? <a href={CONNECT_GITHUB} className={cn(buttonVariants(), "relative z-20 mt-2 h-11 w-full")}>Connect your repository<span className="sr-only">: {p.name}</span></a>
        : main ? <a href={main[0]} className={cn(buttonVariants({ variant: "link" }), ACTION)}>{main[1]}<span className="sr-only">: {p.name}</span></a>
        : p.help ? <div className="relative z-20 self-start [&>button]:mt-0 [&>button]:min-h-11 [&>button]:border-0 [&>button]:bg-transparent [&>button]:px-0 [&>button]:text-primary [&>button]:shadow-none"><PackGuideButton installId={p.id} name={p.name} guide={p.help === "guide"} /></div>
          : <Link href={installedKitPath(p.id)} className={cn(buttonVariants({ variant: "link" }), ACTION)}>What it added<span className="sr-only">: {p.name}</span></Link>}
    </li>
  );
}

/** A Starter Kit of several Workspaces as a card; its page lists the Workspaces and holds Remove. */
export function SolutionCard({ solution: s }: { solution: InstalledSolution }) {
  const href = `/settings/starter-kits/installed/s${s.id}`;
  const count = s.workspaces.length + s.others;
  return (
    <li className={KIT_CARD}>
      <CardCover logo={null} />
      <CardTitle name={s.name} href={href} />
      <p className="mt-0.5 text-[0.8125rem] text-muted-foreground">{count} {count === 1 ? "Workspace" : "Workspaces"}</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-2"><InstalledMark /><span className="fig text-xs text-muted-foreground">version {s.version}</span></div>
      <Link href={href} className={cn(buttonVariants({ variant: "link" }), ACTION)}>Manage<span className="sr-only">: {s.name}</span></Link>
    </li>
  );
}
