"use client";
// One installed Pack as a row of the Packs page (spec 0072; GLOSSARY: Pack): its name, who vouches for it, what it
// added and what needs attention, one main action, and every other action under the row's menu. Which actions a person
// has is decided by what the page was given, and each is checked again where it is done. Everything in a Pack is shown
// as text; its only links are its listing's, shown as plain links that tell the site nothing.
import { ONE_BUTTON_PACKS } from "@ziffr/pack/comes-from";
import { useId, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { PackGuideButton } from "@/components/pack-guide-help";
import { setsUp } from "@/app/use-pack/paths";
import { UNSIGNED_WARNING } from "@ziffr/core/pack";
import type { InstalledPack } from "@ziffr/core/packs";
import type { PackCard } from "@ziffr/core/pack-after-card";
import { PackActions } from "./manage";
import { MarketplaceUpdate } from "./marketplace";
import { IncludedUpdate } from "./included";
import { Publisher } from "./pack-logo";
import { PackPeopleList } from "./pack-people";
import { AddLine, SetUpFromPack } from "./setup";
import { SetUpNotes, waysOf } from "./after-set-up";
import { FillMadeUp } from "./fill-made-up";
import { KIND_LABEL, ListingLink, ORDER, ReportLink } from "./preview-view";
import { MENU_PANEL, useRowMenu } from "./row-menu";
import { KitFacts } from "./browse";

/** An installed Pack as it reaches the browser: of the installer, only the name. */
export type ShownPack = Omit<InstalledPack, "installedBy"> & { installedBy: string | null };

const COUNTED: Record<InstalledPack["added"][number]["kind"], [string, string]> = {
  metric: ["Metric", "Metrics"], dashboard: ["dashboard", "dashboards"], widget: ["widget", "widgets"], deck: ["deck", "decks"],
  workflow: ["Workflow", "Workflows"], view: ["View Design", "View Designs"], theme: ["Theme", "Themes"], look: ["App Look", "App Looks"],
};

// A button or link that may take two lines at 320 pixels rather than push the page sideways.
const WRAPS = "h-auto min-h-11 max-w-full whitespace-normal text-center";
// The same for a button another file draws, in the place this one gives it.
const WRAPPED = "max-w-full [&>button]:mt-0 [&>button]:h-auto [&>button]:min-h-11 [&>button]:max-w-full [&>button]:whitespace-normal";

type Props = {
  pack: ShownPack;
  /** Owners and Admins, never in the demo. */
  manages: boolean;
  /** What the core knows of its set-up, or null. */
  card: PackCard | null;
  /** The newer version that comes with this Ziffr, for one of its own Packs. */
  includedUpdate: string | null;
  /** The newer versions the Marketplace has. */
  marketplaceUpdates: string[];
  /** Why the Marketplace withdrew it, or null. */
  withdrawn: string | null;
  /** The Marketplace's address for reporting it, or null. */
  report: string | null;
  viewer: string;
  practice: boolean;
  /** The Favourite button. */
  heart?: React.ReactNode;
};

/** One row of the installed Packs. */
export function InstalledRow({ pack: p, manages, card, includedUpdate, marketplaceUpdates, withdrawn, report, viewer, practice, heart }: Props) {
  const menu = useRowMenu(p.name);
  const [shows, setShows] = useState({ added: false, people: false });
  const ids = { added: useId(), people: useId() };
  const [first, ...others] = manages ? waysOf(p.id, setsUp(p.added.map((a) => a.kind)), card) : [];
  const main = first ? "way" : p.help ? "guide" : "added";
  const links = [p.listing.homepage, p.listing.support].some((href) => href?.startsWith("https://"));
  const hasMenu = manages || practice || main !== "added" || !!p.people || !!report || links;
  const counts = ORDER.map((k) => [k, p.added.filter((a) => a.kind === k).length] as const).filter(([, n]) => n)
    .map(([k, n]) => `${n} ${COUNTED[k][n === 1 ? 0 : 1]}`).join(", ");
  const toggle = (what: "added" | "people", words: string, variant: "outline" | "ghost") => (
    <Button variant={variant} className={WRAPS} aria-expanded={shows[what]} aria-controls={shows[what] ? ids[what] : undefined} onClick={() => setShows((was) => ({ ...was, [what]: !was[what] }))}>
      {words}<span className="sr-only">: {p.name}</span>
    </Button>
  );
  const reportLink = report && <span className="inline-flex min-h-11 items-center px-2.5"><ReportLink href={report} name={p.name} /></span>;
  return (
    <li className="stock flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[var(--radius-card)] p-4 text-sm sm:px-5">
      <div className="min-w-0 flex-1 basis-60 space-y-1 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h2 className="min-w-0 text-base font-medium">{p.name}</h2>
          <span className="fig text-muted-foreground">version {p.version}</span>
          {heart}
        </div>
        <Publisher author={p.author} logo={p.logo} id={p.packId} signed={p.signed} fromMarketplace={p.source === "marketplace"} included={p.source === "included"} reviewed={p.reviewed} />
        {p.summary && <p className="line-clamp-2">{p.summary}</p>}
        <KitFacts kit={p.about} />
        <p className="text-xs text-muted-foreground">{p.about.priced ? "Paid" : "Free"}</p>
        <p className="text-xs text-muted-foreground">{counts || "Nothing it added is left as it was installed."}</p>
        {p.source === "upload" && !p.signed && <p className="text-xs text-muted-foreground">{UNSIGNED_WARNING}</p>}
        {withdrawn !== null && (
          <p className="flex items-start gap-2 rounded-[var(--radius-control)] border border-destructive/40 p-2.5"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> <span className="min-w-0 break-words"><span className="font-medium">Withdrawn from the Marketplace:</span> {withdrawn} What you installed stays as it is.</span></p>
        )}
        {manages && includedUpdate && <div className={WRAPPED}><IncludedUpdate installId={p.id} name={p.name} version={includedUpdate} /></div>}
        {marketplaceUpdates.map((version) => <div key={version} className={WRAPPED}><MarketplaceUpdate installId={p.id} name={p.name} version={version} /></div>)}
        {manages && <SetUpNotes card={card} />}
      </div>
      <div className="ml-auto flex min-w-0 max-w-full items-center gap-2">
        {/* Plain links: the screens are drawn without the app around them, so each is loaded anew. */}
        {main === "way" && <a href={first![0]} className={buttonVariants({ variant: "outline", className: WRAPS })}>{first![1]}<span className="sr-only">: {p.name}</span></a>}
        {main === "guide" && <div className={WRAPPED}><PackGuideButton installId={p.id} name={p.name} guide={p.help === "guide"} /></div>}
        {main === "added" && toggle("added", "What it added", "outline")}
        {hasMenu && menu.button}
      </div>
      {hasMenu && (
        <div {...menu.panel} className={MENU_PANEL}>
          {main !== "added" && toggle("added", "What it added", "ghost")}
          {main !== "guide" && p.help && <div className={WRAPPED}><PackGuideButton installId={p.id} name={p.name} guide={p.help === "guide"} /></div>}
          {p.people && toggle("people", "Who does what", "ghost")}
          {others.map(([href, words]) => <a key={words} href={href} className={buttonVariants({ variant: "ghost", className: WRAPS })}>{words}<span className="sr-only">: {p.name}</span></a>)}
          {manages && ONE_BUTTON_PACKS[p.packId] && <a href="/settings/usage" className={buttonVariants({ variant: "ghost", className: WRAPS })}>{ONE_BUTTON_PACKS[p.packId]!.button}<span className="sr-only">: {p.name}</span></a>}
          {manages && (
            <>
              {/* A set-up form opens in its button's place and then takes the whole width. */}
              <div className={`${WRAPPED} has-[>div]:w-full`}><SetUpFromPack installId={p.id} viewer={viewer} practice={practice} /></div>
              {p.addable.map((r) => <div key={r.repeat} className={`${WRAPPED} has-[>div]:w-full`}><AddLine installId={p.id} repeat={r.repeat} name={r.name} viewer={viewer} practice={practice} /></div>)}
            </>
          )}
          {practice && <div className="max-w-full [&>div]:mt-0"><FillMadeUp installId={p.id} /></div>}
          {links && <span className="inline-flex min-h-11 flex-wrap items-center gap-x-3 px-2.5 text-xs"><ListingLink href={p.listing.homepage} unsigned={!p.signed}>Its page</ListingLink><ListingLink href={p.listing.support} unsigned={!p.signed}>Help</ListingLink></span>}
          {manages ? <PackActions installId={p.id} name={p.name}>{reportLink}</PackActions> : reportLink}
        </div>
      )}
      {shows.added && (
        <div id={ids.added} className="w-full min-w-0 space-y-2 rounded-[var(--radius-control)] bg-muted p-3 [overflow-wrap:anywhere]">
          <p>{p.summary}</p>
          <p className="text-xs text-muted-foreground">
            {p.source === "included" ? "One of Ziffr’s own Starter Kits. " : p.source === "marketplace" || p.signed ? "From the Marketplace. " : ""}
            Installed {new Date(p.installedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}{p.installedBy ? ` by ${p.installedBy}` : ""}. License: {p.license}.
          </p>
          <AddedList added={p.added} />
        </div>
      )}
      {shows.people && p.people && <div id={ids.people} className="w-full min-w-0"><PackPeopleList people={p.people} /></div>}
    </li>
  );
}

function AddedList({ added }: { added: InstalledPack["added"] }) {
  const by = ORDER.map((k) => [k, added.filter((a) => a.kind === k).map((a) => a.name)] as const).filter(([, names]) => names.length);
  if (!by.length) return null;
  return (
    <dl className="grid gap-x-3 gap-y-1 text-xs sm:grid-cols-[11rem_minmax(0,1fr)]">
      {by.map(([k, names]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{KIND_LABEL[k]}</dt>
          <dd>{names.join(", ")}</dd>
        </div>
      ))}
    </dl>
  );
}
