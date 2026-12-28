"use client";
// A Marketplace Pack's own page (spec 0072; GLOSSARY: Marketplace, Pack, Preview, Sample Data, New creator, Slide-over),
// opened over the list it came from. In this order: name and one sentence, who publishes it and what was checked,
// the words aimed at assistants and, for a Pack that is added from this page, what to confirm, the button, "What happens" and "What you need", the first rows of the dashboard, "What it adds"
// closed, then the tags. Nothing that must be read before adding the Pack is behind a closed part.
// What the Pack adds comes from the signed file; only the sentence (where a moderator edited it), the tags and "New
// creator" come from the listing, which is not signed. All of it is shown as text or drawn by Ziffr's own renderer.
// The button only asks: the core checks the file, who installs and every confirmation again. A Pack that sets something
// up is confirmed once, in the guided set-up that installs it, so this page asks it for no tick.
import { useMemo, useState, useTransition } from "react";
import { ArrowLeft, Check, ChevronDown, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import type { MarketplaceListing } from "@ziffr/core/marketplace";
import type { NumberStyle } from "@ziffr/core/number-style";
import { UNSIGNED_WARNING } from "@ziffr/core/pack";
import { packSample } from "@ziffr/core/pack-sample";
import type { PackPreview } from "@ziffr/core/packs";
import { setsUp } from "@/app/use-pack/paths";
import { hasPackGuide, PackGuideView } from "@/components/pack-guide";
import { PackNumbersView } from "@/components/pack-numbers";
import { DashboardTemplatePreview } from "@/components/preview";
import { useSlideOver } from "@/components/slide-over-host";
import { Button } from "@/components/ui/button";
import { shown } from "@/lib/action-error";
import { useBoxSize } from "@/views/use-box-size";
import { Publisher } from "./pack-logo";
import { PackPeopleList } from "./pack-people";
import { KitCounts } from "./browse";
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

type ViewProps = {
  preview: PackPreview; listing: MarketplaceListing; installed: boolean; viewer: string; numberStyle: NumberStyle;
  /** The button: installs the Pack and says so, or goes on to the guided set-up, which installs it. Throws when that
   * fails, and the page then stays open. */
  install: (confirmed: { unsigned: boolean; assistantTexts: boolean; shareContact?: string; terms?: string }) => Promise<void>;
  /** The price and trial of the signed file. */
  terms?: ShownTerms;
  /** The partner who published it, when the person may send them their name and address. */
  partner?: string;
  /** Shows the Packs with a tag; without it the tags are only named. */
  onTag?: (tag: string) => void;
};

// Each opening is a page of its own: a tick given for one Pack never carries over to the next.
let openings = 0;

/** Opens a Marketplace Pack's page in the side panel, over the list. */
export function useOpenMarketplacePack(): (view: ViewProps) => void {
  const panel = useSlideOver();
  return (view) => panel.open({ title: "Starter Kit", description: "Drawn with Sample Data. Nothing is added until you press the button.", wide: true, content: <MarketplacePackView key={++openings} {...view} /> });
}

/** A Marketplace Pack before it is added, as the side panel shows it. */
export function MarketplacePackView({ preview, listing, installed, viewer, numberStyle, install, partner, terms, onTag }: ViewProps) {
  const panel = useSlideOver();
  const [okUnsigned, setOkUnsigned] = useState(false);
  const [okAssistant, setOkAssistant] = useState(false);
  const [whole, setWhole] = useState(false);
  const [share, setShare] = useState(false);
  const [okTerms, setOkTerms] = useState(false);
  const [pending, start] = useTransition();
  const [box, { w }] = useBoxSize<HTMLDivElement>();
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
  const asks = !guided && (preview.unsigned || preview.assistantTexts.length > 0);
  const ready = !preview.blocked && (!asks || ((okUnsigned || !preview.unsigned) && (okAssistant || !preview.assistantTexts.length))) && (guided || !(partner && terms) || share);
  const press = () => start(async () => {
    const view = box.current;
    try {
      await install({ unsigned: okUnsigned, assistantTexts: okAssistant, shareContact: share ? partner : undefined, terms: terms && okTerms ? terms.mark : undefined });
      // Only this page goes back: one the person has left meanwhile must not close what they opened since.
      if (view?.isConnected) panel.back();
    } catch (e) {
      toast.error("Not added", { description: shown(e) });
    }
  });
  return (
    <div ref={box} className="phone-fields @container space-y-5 pb-2 text-sm break-words">
      <div className="space-y-3">
        <div>
          <h3 className="flex flex-wrap items-center gap-2 text-[length:var(--text-xl)] leading-tight font-semibold [overflow-wrap:anywhere]">
            {manifest.name}
            {installed && <span className="flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-normal"><Check aria-hidden className="size-3" /> Installed</span>}
          </h3>
          <p className="mt-2 max-w-[62ch] text-base">{sentence}</p>
        </div>
        <Publisher author={manifest.author.name} logo={preview.logo} id={manifest.id} signed={!preview.unsigned} fromMarketplace={preview.source === "marketplace"} included={preview.source === "included"} reviewed={preview.reviewed} />
        <KitCounts kit={listing} />
        {listing.newCreator && <p><span className="rounded-full border border-input px-2 py-0.5 text-xs">New creator</span></p>}
        {preview.unsigned && <p className="flex items-start gap-2 rounded-[var(--radius-control)] bg-muted p-2.5"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> {UNSIGNED_WARNING}</p>}
        {preview.assistantTexts.length > 0 && (
          <div className="rounded-[var(--radius-control)] border border-input p-2.5">
            <p className="font-medium">Words aimed at AI assistants</p>
            <p className="text-xs text-muted-foreground">These texts read like instructions to an assistant. Assistants connected to this Workspace read Metric descriptions; they can do only what their key allows, but read these before you add it.</p>
            <ul className="mt-1 space-y-1 text-xs">{preview.assistantTexts.map((t) => <li key={t.path}><code>{t.path}</code>: &ldquo;{t.text}&rdquo;</li>)}</ul>
          </div>
        )}
        {preview.blocked ? <p role="alert" className="font-medium">{preview.blocked}</p> : asks && (
          <div className="space-y-2">
            {preview.unsigned && <label className="flex min-h-11 items-center gap-2"><NativeCheckbox checked={okUnsigned} onChange={(e) => setOkUnsigned(e.target.checked)} /> I add a file the Marketplace did not check.</label>}
            {preview.assistantTexts.length > 0 && <label className="flex min-h-11 items-center gap-2"><NativeCheckbox checked={okAssistant} onChange={(e) => setOkAssistant(e.target.checked)} /> I read the words aimed at assistants.</label>}
          </div>
        )}
        {/* The guided set-up asks at "Set it up", where the Pack is installed. */}
        {terms && !guided && !preview.blocked && <PartnerPrice terms={terms} checked={okTerms} onChange={setOkTerms} />}
        {/* The guided set-up asks its own at "Set it up", where the Pack is installed. */}
        {partner && !guided && !preview.blocked && <PartnerContact partner={partner} required={Boolean(terms)} checked={share} onChange={setShare} />}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button size="lg" className="h-11 px-6" disabled={!ready || pending} onClick={press}>{guided ? "Use this Starter Kit" : "Add to my Workspace"}</Button>
          <Button size="lg" variant="outline" className="h-11" onClick={panel.back}><ArrowLeft aria-hidden /> Back to the list</Button>
        </div>
      </div>
      {manifest.setUp && (
        <div className="grid gap-5 @2xl:grid-cols-2 @2xl:gap-8">
          <Lines title="What happens" lines={manifest.setUp.happens} />
          <Lines title="What you need" lines={manifest.setUp.needs ?? []} />
        </div>
      )}
      {dashboard && drawn && (
        <figure className="space-y-3 rounded-[var(--radius-card)] border border-border bg-[var(--muted)] p-3 sm:p-4">
          <figcaption className="text-xs text-muted-foreground">The dashboard &ldquo;{dashboard.name}&rdquo;, drawn with Sample Data. These are not your numbers.</figcaption>
          {/* The frame's own padding is taken off the width the drawing is given. */}
          {w > 0 && <DashboardTemplatePreview template={drawn} viewer={viewer} numberStyle={numberStyle} width={w - ITEM_FRAME} pack={own} stacked={stacked ? (whole ? widgets.length : STACKED_WIDGETS) : undefined} className="mx-auto" unmarked />}
          {tall && <Button type="button" variant="outline" className="mx-auto flex h-11 w-full sm:h-9 sm:w-fit" aria-expanded={whole} onClick={() => setWhole((v) => !v)}>{whole ? "Show less" : "Show the whole dashboard"}</Button>}
        </figure>
      )}
      <details className="group border-y border-border">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 py-2 font-medium [&::-webkit-details-marker]:hidden">
          <span>What it adds <span className="fig font-normal text-muted-foreground">{preview.items.length} item{preview.items.length === 1 ? "" : "s"}</span></span>
          <ChevronDown aria-hidden className="size-4 shrink-0 transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-4 pb-4">
          {manifest.summary !== sentence && <p>{manifest.summary}</p>}
          <p className="text-xs text-muted-foreground">Version <span className="fig">{manifest.version}</span>, by {manifest.author.name}, under {manifest.license}.</p>
          <PackNumbersView overview={preview.overview} />
          {preview.people && <PackPeopleList people={preview.people} />}
          <PackItems items={preview.items} drawn={dashboard?.key} pack={own} viewer={viewer} numberStyle={numberStyle} width={w ? Math.min(ITEM_WIDTH, w - ITEM_FRAME) : ITEM_WIDTH} />
        </div>
      </details>
      {manifest.guide && hasPackGuide(manifest.guide) && (
        <details>
          <summary className="cursor-pointer py-3 font-medium">How it works</summary>
          <PackGuideView guide={manifest.guide} author={manifest.author.name} />
        </details>
      )}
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
      {/* An older Marketplace says nothing of ratings or Comments, and is not asked for them. */}
      {(listing.commentCount !== undefined || listing.ratingCount !== undefined) && <Comments packId={listing.id} />}
      <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground max-md:[&_a]:inline-flex max-md:[&_a]:min-h-11 max-md:[&_a]:min-w-11 max-md:[&_a]:items-center">
        <ListingLink href={manifest.listing?.homepage} unsigned={preview.unsigned}>Its page</ListingLink>
        {preview.report && <ReportLink href={preview.report} name={manifest.name} />}
      </p>
    </div>
  );
}

function Lines({ title, lines }: { title: string; lines: string[] }) {
  if (!lines.length) return null;
  return (
    <section>
      <h4 className="mb-2 font-semibold">{title}</h4>
      <ul className="space-y-1.5">
        {lines.map((l, i) => <li key={i} className="flex items-start gap-2"><Check aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" /> <span className="min-w-0">{l}</span></li>)}
      </ul>
    </section>
  );
}
