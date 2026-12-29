"use client";
// A Marketplace Starter Kit's own page (specs 0072 and 0143; GLOSSARY: Marketplace, Starter Kit, Preview, Sample Data,
// New creator), laid out as on the Marketplace: logo, name, rating and price; the button and the heart; screenshots;
// the tabs Overview, What's included, Ratings and comments, Version history; beside them Includes, Works with and
// Details. In the app only: what to confirm before adding, the words aimed at assistants, the dashboard drawn with Sample
// Data, and what the Workspace has of it. Nothing that must be read before adding is behind a tab.
// What the kit adds, its author and its price come from the signed file, and the Partner mark from the signed statement;
// the sentence (where a moderator edited it), the pictures, the counts, the tags and "New creator" come from the listing, which is not signed. All of it is shown as text or drawn by Ziffr's
// own renderer. The button only asks: the core checks the file, who installs and every confirmation again. A kit that
// sets something up is confirmed once, in the guided set-up that installs it, so this page asks it for no tick.
import { ComingFlows, flowsMark, type Flow } from "@/app/kit-offers/flow-list";
import { PICTURE_GROUND } from "@/app/settings/starter-kits/pack-logo";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import type { MarketplaceListing } from "@ziffr/core/marketplace";
import type { NumberStyle } from "@ziffr/core/number-style";
import { UNSIGNED_WARNING } from "@ziffr/core/pack";
import { packSample } from "@ziffr/core/pack-sample";
import type { PackPreview } from "@ziffr/core/packs";
import { CONNECT_GITHUB, GITHUB_KIT_ID, setsUp } from "@/app/use-pack/paths";
import { hasPackGuide, PackGuideView } from "@/components/pack-guide";
import { PackNumbersView } from "@/components/pack-numbers";
import { DashboardTemplatePreview } from "@/components/preview";
import { Button, buttonVariants } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { shown } from "@/lib/action-error";
import { cn } from "@/lib/utils";
import { useBoxSize } from "@/views/use-box-size";
import { Publisher } from "./pack-logo";
import { PackPeopleList } from "./pack-people";
import { KitCounts, valueLabel } from "./browse";
import { InstalledMark, ListedPicture, NoShot, PublisherName, RatingWords } from "./marketplace-card";
import { aboutListing } from "@ziffr/core/kit-browse";
import { Comments } from "./comments";
import type { ShownTerms } from "@ziffr/core/kit-lock";
import { PartnerContact, PartnerPrice } from "./partner-offer";
import { ListingLink, PackItems, ReportLink } from "./preview-view";
import { NativeCheckbox } from "@/components/ui/native-checkbox";

// Narrower than this, a whole dashboard drawn to scale cannot be read: its widgets are shown one below the other.
const SCALED_FROM = 640;
const STACKED_WIDGETS = 2;
// A dashboard taller than this many rows is first shown by the widgets that start within them.
const FIRST_ROWS = 9;
// The width of a drawing in the list of items, and what its card takes of the room around it.
const ITEM_WIDTH = 300;
const ITEM_FRAME = 34;
// The most the main column is wide.
const COLUMN = 760;

type ViewProps = {
  preview: PackPreview; listing: MarketplaceListing; installed: boolean; viewer: string; numberStyle: NumberStyle;
  /** The button: installs the Pack and says so, or goes on to the guided set-up, which installs it. Throws when that
   * fails, and the page then stays open. */
  install: (confirmed: { unsigned: boolean; assistantTexts: boolean; shareContact?: string; terms?: string; flows?: string }) => Promise<void>;
  /** The automation flows of the signed file, each with its report. */
  flows?: Flow[];
  /** The price and trial of the signed file. */
  terms?: ShownTerms;
  /** The partner who published it, when the person may send them their name and address. */
  partner?: string;
  /** The signed statement names a partner as its publisher. */
  fromPartner?: boolean;
  /** Shows the Packs with a tag; without it the tags are only named. */
  onTag?: (tag: string) => void;
  /** The Favourite button. */
  heart?: React.ReactNode;
  /** What the Workspace has of it, with its actions (Set it up, Update, Uninstall). */
  have?: React.ReactNode;
  /** The kit's page on the Marketplace, for its file and older versions. */
  page?: string;
};

/** A Marketplace Starter Kit's page, before and after it is added. */
export function MarketplacePackView({ preview, flows, listing, installed, viewer, numberStyle, install, partner, fromPartner, terms, onTag, heart, have, page }: ViewProps) {
  const [tab, setTab] = useState("overview");
  const [okUnsigned, setOkUnsigned] = useState(false);
  const [okAssistant, setOkAssistant] = useState(false);
  const [whole, setWhole] = useState(false);
  const [share, setShare] = useState(false);
  const [okTerms, setOkTerms] = useState(false);
  const [pending, start] = useTransition();
  const [box] = useBoxSize<HTMLDivElement>();
  // What is drawn to scale goes by the room in its own column: beside Details that is less than the page.
  const [column, { w }] = useBoxSize<HTMLDivElement>();
  const own = useMemo(() => packSample(preview.sample.pack, preview.sample.metrics), [preview.sample]);
  const { manifest } = preview;
  const dashboard = preview.items.find((i) => i.kind === "dashboard");
  const sentence = listing.description ?? manifest.setUp?.line ?? manifest.summary;
  const widgets = dashboard?.body.widgets ?? [];
  const stacked = w > 0 && w < SCALED_FROM;
  const first = widgets.filter((x) => x.y < FIRST_ROWS);
  const tall = stacked ? widgets.length > STACKED_WIDGETS : first.length < widgets.length;
  const drawn = dashboard && (stacked || whole || !tall ? dashboard : { slots: dashboard.slots, body: { widgets: first } });
  const guided = setsUp(preview.items.map((i) => i.kind));
  // What is ticked here goes with the install from this page; the guided set-up asks for its own at "Set it up".
  const asks = !guided && manifest.id !== GITHUB_KIT_ID && (preview.unsigned || preview.assistantTexts.length > 0);
  const ready = !preview.blocked && (!asks || ((okUnsigned || !preview.unsigned) && (okAssistant || !preview.assistantTexts.length))) && (guided || !(partner && terms) || share);
  const press = () => start(async () => {
    try {
      await install({ unsigned: okUnsigned, assistantTexts: okAssistant, shareContact: share ? partner : undefined, terms: terms && okTerms ? terms.mark : undefined, flows: flowsMark(flows) });
    } catch (e) {
      toast.error("Not added", { description: shown(e) });
    }
  });
  const about = aboutListing(listing);
  const phoneShot = (s: { phone?: boolean }) => (s.phone ? "max-w-[12rem]" : "max-w-[80vw]");
  const counts = INCLUDES.map(([kind, label]) => [label, preview.items.filter((i) => i.kind === kind).length] as const).filter(([, n]) => n);
  const works = listing.worksWith?.length ? listing.worksWith : about.worksWith;
  const rates = listing.commentCount !== undefined || listing.ratingCount !== undefined;
  const fn = listing.audience?.functions?.[0];
  return (
    <div ref={box} className="phone-fields @container pb-2 text-sm break-words">
      <nav aria-label="Breadcrumb" className="mb-2 flex flex-wrap items-center gap-x-2 text-muted-foreground">
        <Link href="/settings/starter-kits" className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">All Starter Kits</Link>
        {fn && <><span aria-hidden>&rsaquo;</span><span>{valueLabel("functions", fn)}</span></>}
      </nav>
      <div className="flex items-start gap-4 sm:gap-5">
        <ListedPicture path={listing.icon} alt="" className={cn("size-16 shrink-0 rounded-xl border border-border object-contain p-2 sm:size-24", PICTURE_GROUND)} />
        <div className="min-w-0 flex-1">
          <h1 className="flex flex-wrap items-center gap-2 text-2xl leading-tight font-[650] tracking-tight [overflow-wrap:anywhere] sm:text-[1.728rem]">
            {manifest.name}
            {installed && <InstalledMark />}
          </h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-muted-foreground">
            <PublisherName listing={{ author: manifest.author.name }} kit={{ author: manifest.id.startsWith("ziffr/") ? "ziffr" : fromPartner ? "partner" : "community" }} />
            {listing.ratingCount ? <RatingWords listing={listing} /> : listing.ratingCount !== undefined && <span>No ratings yet</span>}
            <span className="font-medium text-foreground">{terms?.price ?? "Free"}</span>
            {listing.newCreator && <span className="rounded-full border border-input px-2 py-0.5 text-xs text-foreground">New creator</span>}
          </p>
          <p className="mt-2 max-w-[62ch] text-base">{sentence}</p>
        </div>
      </div>
      <div className="mt-5 space-y-3">
        {preview.unsigned && <p className="flex items-start gap-2 rounded-[var(--radius-control)] bg-muted p-2.5"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> {UNSIGNED_WARNING}</p>}
        {preview.assistantTexts.length > 0 && (
          <div className="rounded-[var(--radius-control)] border border-input p-2.5">
            <p className="font-medium">Words aimed at AI assistants</p>
            <p className="text-xs text-muted-foreground">These texts read like instructions to an assistant. Assistants connected to this Workspace read Metric descriptions; they can do only what their key allows, but read these before you add it.</p>
            <ul className="mt-1 space-y-1 text-xs">{preview.assistantTexts.map((t) => <li key={t.path}><code>{t.path}</code>: &ldquo;{t.text}&rdquo;</li>)}</ul>
          </div>
        )}
        {/* The guided set-up shows the flows again at "Set it up". */}
        {!installed && !preview.blocked && <ComingFlows flows={flows} />}
        {preview.blocked ? <p role="alert" className="font-medium">{preview.blocked}</p> : !installed && asks && (
          <div className="space-y-2">
            {preview.unsigned && <label className="flex min-h-11 items-center gap-2"><NativeCheckbox checked={okUnsigned} onChange={(e) => setOkUnsigned(e.target.checked)} /> I add a file the Marketplace did not check.</label>}
            {preview.assistantTexts.length > 0 && <label className="flex min-h-11 items-center gap-2"><NativeCheckbox checked={okAssistant} onChange={(e) => setOkAssistant(e.target.checked)} /> I read the words aimed at assistants.</label>}
          </div>
        )}
        {/* The guided set-up asks at "Set it up", where the Pack is installed. */}
        {terms && !guided && !installed && !preview.blocked && <PartnerPrice terms={terms} checked={okTerms} onChange={setOkTerms} />}
        {partner && !guided && !installed && !preview.blocked && <PartnerContact partner={partner} required={Boolean(terms)} checked={share} onChange={setShare} />}
        <div className="flex flex-wrap items-center gap-2">
          {/* The GitHub kit is connected rather than added or set up; once added, its button is in `have`. */}
          {!installed && (manifest.id === GITHUB_KIT_ID
            ? <a href={CONNECT_GITHUB} className={buttonVariants({ size: "lg", className: "h-12 px-7 text-base max-sm:flex-1" })}>Connect your repository</a>
            : <Button size="lg" className="h-12 px-7 text-base max-sm:flex-1" disabled={!ready || pending} onClick={press}>{guided ? "Use this Starter Kit" : "Add to my Workspace"}</Button>)}
          {heart}
        </div>
        {have}
      </div>
      {!listing.screenshots?.length ? (
        <NoShot className="my-6 aspect-[8/5] h-[200px] max-w-full rounded-xl border border-border sm:h-[300px]"
          logo={listing.icon && <ListedPicture path={listing.icon} alt="" className={cn("size-24 rounded-lg border border-border object-contain p-2", PICTURE_GROUND)} />} />
      ) : (
        <ul aria-label="Screenshots" tabIndex={0} className="my-6 flex gap-3 overflow-x-auto pb-2">
          {listing.screenshots!.map((s) => (
            <li key={s.path} className="shrink-0">
              <ListedPicture path={s.path} alt={s.alt ?? "Screenshot"} className={cn("h-[200px] w-auto rounded-xl border border-border object-contain sm:h-[300px]", PICTURE_GROUND, phoneShot(s))} />
            </li>
          ))}
        </ul>
      )}
      <div className="mt-6 grid gap-x-12 @3xl:grid-cols-[minmax(0,1fr)_17.5rem]">
        <div ref={column} className="min-w-0">
        <Tabs value={tab} onValueChange={setTab} className="min-w-0">
          <TabsList variant="line" aria-label="About this Starter Kit" className="h-auto! w-full flex-wrap justify-start gap-x-6 border-b border-border p-0">
            {TABS.filter(([v]) => v !== "ratings" || rates).map(([v, label]) => <TabsTrigger key={v} value={v} className={TAB}>{label}</TabsTrigger>)}
          </TabsList>
          <TabsContent value="overview" keepMounted className="min-w-0 space-y-5 pt-4">
            <section>
              <h2 className="mb-2 text-base font-semibold">About</h2>
              <p className="max-w-[68ch]">{manifest.summary}</p>
            </section>
            {manifest.setUp && <Lines title="How it works" lines={manifest.setUp.happens} ordered />}
            {manifest.setUp && <Lines title="You need" lines={manifest.setUp.needs ?? []} />}
            {dashboard && drawn && (
              <figure className="space-y-3 rounded-[var(--radius-card)] border border-border bg-[var(--muted)] p-3 sm:p-4">
                <figcaption className="text-xs text-muted-foreground">The dashboard &ldquo;{dashboard.name}&rdquo;, drawn with Sample Data. These are not your numbers.</figcaption>
                {/* The frame's own padding is taken off the width the drawing is given. */}
                {w > 0 && <DashboardTemplatePreview template={drawn} viewer={viewer} numberStyle={numberStyle} width={Math.min(w, COLUMN) - ITEM_FRAME} pack={own} stacked={stacked ? (whole ? widgets.length : STACKED_WIDGETS) : undefined} className="mx-auto" unmarked />}
                {tall && <Button type="button" variant="outline" className="mx-auto flex h-11 w-full sm:w-fit" aria-expanded={whole} onClick={() => setWhole((v) => !v)}>{whole ? "Show less" : "Show the whole dashboard"}</Button>}
              </figure>
            )}
            {manifest.guide && hasPackGuide(manifest.guide) && <PackGuideView guide={manifest.guide} author={manifest.author.name} />}
          </TabsContent>
          <TabsContent value="included" keepMounted className="space-y-4 pt-4">
            <KitCounts kit={listing} />
            <p className="font-medium">What it adds <span className="fig font-normal text-muted-foreground">{preview.items.length} item{preview.items.length === 1 ? "" : "s"}</span></p>
            <PackNumbersView overview={preview.overview} />
            {preview.people && <PackPeopleList people={preview.people} />}
            <PackItems items={preview.items} drawn={dashboard?.key} pack={own} viewer={viewer} numberStyle={numberStyle} width={w ? Math.min(ITEM_WIDTH, w - ITEM_FRAME) : ITEM_WIDTH} />
          </TabsContent>
          {rates && (
            <TabsContent value="ratings" keepMounted className="space-y-3 pt-4">
              {tab === "ratings" && <Comments packId={listing.id} />}
            </TabsContent>
          )}
          <TabsContent value="history" keepMounted className="space-y-3 pt-4">
            <p><span className="fig font-semibold">{manifest.version}</span>{listing.published && <span className="text-muted-foreground"> · {day(listing.published)}</span>}</p>
            {manifest.whatsNew && <p>{manifest.whatsNew}</p>}
            {page && <p><ListingLink href={page} unsigned={false}>Earlier versions on the Marketplace</ListingLink></p>}
          </TabsContent>
        </Tabs>
        </div>
        <aside className="min-w-0 space-y-5">
          {counts.length > 0 && <Facts title="Includes" rows={counts.map(([k, n]) => [k, String(n)])} />}
          {works.length > 0 && (
            <section>
              <h2 className={SIDE}>Works with</h2>
              <ul className="flex flex-wrap gap-2">{works.map((v) => <li key={v} className="rounded-full border border-border bg-card px-3 py-1">{v}</li>)}</ul>
            </section>
          )}
          {listing.flows?.length ? (
            <section>
              <h2 className={SIDE}>n8n workflows</h2>
              <ul className="space-y-1">{listing.flows.map((f) => <li key={f} className="[overflow-wrap:anywhere]">{f}</li>)}</ul>
            </section>
          ) : null}
          <Facts title="Details" rows={[["Version", manifest.version], ...(listing.published ? [["Updated", day(listing.published)] as [string, string]] : []), ["Licence", licenseName(manifest.license)]]} />
          <Publisher author={manifest.author.name} logo={preview.logo} id={manifest.id} signed={!preview.unsigned} fromMarketplace={preview.source === "marketplace"} included={preview.source === "included"} reviewed={preview.reviewed} />
          {Boolean(listing.tags?.length) && (
            <ul aria-label="Tags" className="flex flex-wrap gap-2">
              {listing.tags!.map((t) => (
                <li key={t} className="min-w-0">
                  {onTag
                    ? <Button type="button" variant="outline" size="sm" className="h-11 rounded-full text-xs [overflow-wrap:anywhere] sm:h-9" aria-label={`Starter Kits tagged ${t}`} onClick={() => onTag(t)}>{t}</Button>
                    : <span className="inline-block rounded-full border border-input px-3 py-1 text-xs [overflow-wrap:anywhere]">{t}</span>}
                </li>
              ))}
            </ul>
          )}
          <p className="flex flex-col items-start text-xs text-muted-foreground [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center">
            {page && <ListingLink href={page}>Download the file on the Marketplace</ListingLink>}
            <ListingLink href={manifest.listing?.homepage} unsigned={preview.unsigned}>Its page</ListingLink>
            {preview.report && <ReportLink href={preview.report} name={manifest.name} />}
          </p>
        </aside>
      </div>
    </div>
  );
}

const TABS = [["overview", "Overview"], ["included", "What\u2019s included"], ["ratings", "Ratings and comments"], ["history", "Version history"]] as const;
const TAB = "h-11 after:hidden flex-none rounded-none border-0 border-b-2 border-transparent px-0 font-[550] text-muted-foreground data-active:border-foreground data-active:bg-transparent data-active:shadow-none dark:data-active:border-foreground dark:data-active:bg-transparent";
const SIDE = "mb-1.5 text-sm font-semibold text-muted-foreground";
const INCLUDES: [PackPreview["items"][number]["kind"], string][] = [["metric", "Metrics"], ["dashboard", "Dashboards"], ["widget", "Widgets"], ["deck", "Decks"], ["workflow", "Workflows"], ["view", "View Designs"], ["theme", "Themes"], ["look", "App Looks"]];
const day = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }); };

/** A licence as people read it, as on the Marketplace; files keep the id. */
const licenseName = (id: string) => (id === "CC-BY-4.0" ? "CC BY 4.0" : id);

function Facts({ title, rows }: { title: string; rows: [string, string][] }) {
  return (
    <section>
      <h2 className={SIDE}>{title}</h2>
      <dl className="space-y-1">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt>{k}</dt><dd className="fig text-right">{v}</dd></div>)}</dl>
    </section>
  );
}

function Lines({ title, lines, ordered }: { title: string; lines: string[]; ordered?: boolean }) {
  if (!lines.length) return null;
  const List = ordered ? "ol" : "ul";
  return (
    <section>
      <h2 className="mb-2 text-base font-semibold">{title}</h2>
      <List className={cn("space-y-1.5 pl-5", ordered ? "list-decimal" : "list-disc")}>
        {lines.map((l, i) => <li key={i}>{l}</li>)}
      </List>
    </section>
  );
}
