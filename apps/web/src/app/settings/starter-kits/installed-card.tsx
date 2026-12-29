"use client";
// An installed Starter Kit as a card (specs 0072 and 0143; GLOSSARY: Starter Kit, Marketplace): picture or logo, name,
// publisher and mark, three lines, its state and one main action. The card leads to the kit's own page, which holds
// everything else. The mark and the logo are decided by where Ziffr got the kit (`about.author`, `packVoucher`), never
// by what a file says about itself.
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { packVoucher } from "@ziffr/core/pack-voucher";
import type { MarketplaceListing } from "@ziffr/core/marketplace";
import type { PackCard } from "@ziffr/core/pack-after-card";
import type { InstalledSolution } from "@ziffr/core/solutions";
import { setsUp } from "@/app/use-pack/paths";
import { PackGuideButton } from "@/components/pack-guide-help";
import { buttonVariants } from "@/components/ui/button";
import { Wordmark } from "@/components/wordmark";
import { cn } from "@/lib/utils";
import { waysOf } from "./after-set-up";
import type { ShownPack } from "./installed";
import { CARD_LIT, CardCover, cardShot, InstalledMark, NoShot, PublisherName } from "./marketplace-card";
import { PICTURE_GROUND } from "./pack-logo";

/** The grid of cards, the same as the Marketplace's list. */
export const KIT_GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,14rem),1fr))] gap-4";

/** Where an installed kit's own page is. */
const installedKitPath = (installId: number) => `/settings/starter-kits/installed/${installId}`;

const CARD = "stock group/card relative flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-card)] text-sm";
// Above the card's stretched link, so that it can be pressed.
const ACTION = "relative z-20 h-auto min-h-11 max-w-full whitespace-normal text-center";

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
    <li className={cn(CARD, CARD_LIT)}>
      <CardCover shot={listing && cardShot(listing)?.path} logo={installedLogo(p)} />
      <div className="flex items-start gap-2.5 px-4 pt-3.5 pb-0.5">
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <h3 className="text-base leading-snug font-semibold">
            <Link href={installedKitPath(p.id)} className="after:absolute after:inset-0 after:z-10">{p.name}</Link>
          </h3>
          <p className="text-[0.8125rem] text-muted-foreground">
            {unchecked ? `by ${p.author}` : <PublisherName listing={{ author: p.author }} kit={p.about} />}
          </p>
        </div>
        {heart && <span className="relative z-20 -mt-2 -mr-3">{heart}</span>}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 px-4 pt-2 pb-3.5">
        <p className="line-clamp-3 text-muted-foreground [overflow-wrap:anywhere]">{p.summary}</p>
        {unchecked && <p className="text-xs">Uploaded file, not checked by the Marketplace</p>}
        {withdrawn && <p className="flex items-center gap-1.5 text-xs"><TriangleAlert aria-hidden className="size-3.5 shrink-0" />Withdrawn from the Marketplace</p>}
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
          <InstalledMark />
          <span className="fig text-xs text-muted-foreground">version {p.version}</span>
          {update && <span className="rounded-full bg-muted px-2 py-0.5 text-xs">Update available</span>}
        </div>
        {/* A plain link: the screens are drawn without the app around them, so each is loaded anew. */}
        {main ? <a href={main[0]} className={buttonVariants({ variant: "outline", className: ACTION })}>{main[1]}<span className="sr-only">: {p.name}</span></a>
          : p.help ? <div className="relative z-20 [&>button]:mt-0 [&>button]:min-h-11 [&>button]:w-full"><PackGuideButton installId={p.id} name={p.name} guide={p.help === "guide"} /></div>
            : <Link href={installedKitPath(p.id)} className={buttonVariants({ variant: "outline", className: ACTION })}>What it added<span className="sr-only">: {p.name}</span></Link>}
      </div>
    </li>
  );
}

/** A Starter Kit of several Workspaces as a card; its page lists the Workspaces and holds Remove. */
export function SolutionCard({ solution: s }: { solution: InstalledSolution }) {
  const href = `/settings/starter-kits/installed/s${s.id}`;
  const count = s.workspaces.length + s.others;
  return (
    <li className={cn(CARD, CARD_LIT)}>
      <CardCover logo={null} />
      <div className="flex flex-1 flex-col gap-1.5 px-4 pt-3.5 pb-3.5 [overflow-wrap:anywhere]">
        <h3 className="text-base leading-snug font-semibold"><Link href={href} className="after:absolute after:inset-0 after:z-10">{s.name}</Link></h3>
        <p className="text-muted-foreground">{count} {count === 1 ? "Workspace" : "Workspaces"}</p>
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-2"><InstalledMark /><span className="fig text-xs text-muted-foreground">version {s.version}</span></div>
        <Link href={href} className={buttonVariants({ variant: "outline", className: ACTION })}>Manage<span className="sr-only">: {s.name}</span></Link>
      </div>
    </li>
  );
}
