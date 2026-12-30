"use client";
// One installed Pack in full, on its own page (specs 0072 and 0143; GLOSSARY: Pack): its name, who vouches for it, what
// it added, what it needs, what needs attention and every action. The lists show it as a card (installed-card.tsx).
// Which actions a person has is decided by what the page was given, and each is checked again where it is done. Everything in a Pack is shown
// as text; its only links are its listing's, shown as plain links that tell the site nothing.
import { KitTags } from "./kit-tags";
import { ONE_BUTTON_PACKS } from "@ziffr/pack/comes-from";
import { TriangleAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { PackGuideButton } from "@/components/pack-guide-help";
import { CONNECT_GITHUB, GITHUB_KIT_ID, setsUp } from "@/app/use-pack/paths";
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
};

/** Everything about one installed Pack, open: nothing is behind a menu. */
export function InstalledPanel({ pack: p, manages, card, includedUpdate, marketplaceUpdates, withdrawn, report, viewer, practice }: Props) {
  const all = manages ? waysOf(p.id, setsUp(p.added.map((a) => a.kind)), card) : [];
  // The GitHub kit is connected rather than set up: that comes first, and "Set it up" would only lead to the same page.
  const ways: [string, string][] = manages && p.packId === GITHUB_KIT_ID ? [[CONNECT_GITHUB, "Connect your repository"], ...all.filter(([href]) => href !== `/use-pack/${p.id}`)] : all;
  const links = [p.listing.homepage, p.listing.support].some((href) => href?.startsWith("https://"));
  const counts = ORDER.map((k) => [k, p.added.filter((a) => a.kind === k).length] as const).filter(([, n]) => n)
    .map(([k, n]) => `${n} ${COUNTED[k][n === 1 ? 0 : 1]}`).join(", ");
  const reportLink = report && <span className="inline-flex min-h-11 items-center px-2.5"><ReportLink href={report} name={p.name} /></span>;
  return (
    <li className="stock space-y-4 rounded-[var(--radius-card)] p-4 text-sm [overflow-wrap:anywhere] sm:px-5">
      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h2 className="min-w-0 text-base font-medium">{p.name}</h2>
          <span className="fig text-muted-foreground">version {p.version}</span>
        </div>
        {/* The one place the trust wording stands in full, also for an uploaded or unsigned file. */}
        <Publisher author={p.author} logo={p.logo} id={p.packId} signed={p.signed} fromMarketplace={p.source === "marketplace"} included={p.source === "included"} reviewed={p.reviewed} />
        {p.summary && <p>{p.summary}</p>}
        <KitFacts kit={p.about} />
        <KitTags tags={p.tags} />
        <p className="text-xs text-muted-foreground">{p.about.priced ? "Paid" : "Free"}</p>
        {withdrawn !== null && (
          <p className="flex items-start gap-2 rounded-[var(--radius-control)] border border-destructive/40 p-2.5"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> <span className="min-w-0 break-words"><span className="font-medium">Withdrawn from the Marketplace:</span> {withdrawn} What you installed stays as it is.</span></p>
        )}
        {manages && includedUpdate && <div className={WRAPPED}><IncludedUpdate installId={p.id} name={p.name} version={includedUpdate} /></div>}
        {marketplaceUpdates.map((version) => <div key={version} className={WRAPPED}><MarketplaceUpdate installId={p.id} name={p.name} version={version} /></div>)}
        {manages && <SetUpNotes card={card} />}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {/* Plain links: the screens are drawn without the app around them, so each is loaded anew. */}
        {ways.map(([href, words], i) => <a key={words} href={href} className={buttonVariants({ variant: i ? "outline" : "default", className: WRAPS })}>{words}<span className="sr-only">: {p.name}</span></a>)}
        {manages && p.sheets?.map((tool) => <a key={tool} href={`/connect-${tool === "google" ? "google-sheet" : "excel"}?install=${p.id}`} className={buttonVariants({ variant: "outline", className: WRAPS })}>Connect your {tool === "google" ? "Google Sheet" : "Excel workbook"}<span className="sr-only">: {p.name}</span></a>)}
        {p.help && <div className={WRAPPED}><PackGuideButton installId={p.id} name={p.name} guide={p.help === "guide"} /></div>}
        {manages && ONE_BUTTON_PACKS[p.packId] && <a href="/settings/usage" className={buttonVariants({ variant: "outline", className: WRAPS })}>{ONE_BUTTON_PACKS[p.packId]!.button}<span className="sr-only">: {p.name}</span></a>}
        {manages && (
          <>
            {/* A set-up form opens in its button's place and then takes the whole width. */}
            <div className={`${WRAPPED} has-[>div]:w-full`}><SetUpFromPack installId={p.id} viewer={viewer} practice={practice} /></div>
            {p.addable.map((r) => <div key={r.repeat} className={`${WRAPPED} has-[>div]:w-full`}><AddLine installId={p.id} repeat={r.repeat} name={r.name} viewer={viewer} practice={practice} /></div>)}
          </>
        )}
        {practice && <div className="max-w-full [&>div]:mt-0"><FillMadeUp installId={p.id} /></div>}
      </div>
      <section aria-label="What it added" className="space-y-2 rounded-[var(--radius-control)] bg-muted p-3">
        <h3 className="font-medium">What it added</h3>
        <p>{counts || "Nothing it added is left as it was installed."}</p>
        <p className="text-xs text-muted-foreground">
          {p.source === "included" ? "One of Ziffr’s own Starter Kits. " : p.source === "marketplace" || p.signed ? "From the Marketplace. " : ""}
          Installed {new Date(p.installedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}{p.installedBy ? ` by ${p.installedBy}` : ""}. License: {p.license}.
        </p>
        <AddedList added={p.added} />
      </section>
      {p.people && <section aria-label="Who does what" className="space-y-2"><h3 className="font-medium">Who does what</h3><PackPeopleList people={p.people} /></section>}
      {(links || manages || report) && (
        <div className="flex flex-wrap items-center gap-2">
          {links && <span className="inline-flex min-h-11 flex-wrap items-center gap-x-3 text-xs"><ListingLink href={p.listing.homepage} unsigned={!p.signed}>Its page</ListingLink><ListingLink href={p.listing.support} unsigned={!p.signed}>Help</ListingLink></span>}
          {manages ? <PackActions installId={p.id} name={p.name}>{reportLink}</PackActions> : reportLink}
        </div>
      )}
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
