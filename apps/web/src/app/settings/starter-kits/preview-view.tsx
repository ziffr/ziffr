"use client";
// A Pack's Preview (specs 0030, 0058 and 0068; GLOSSARY: Pack, Preview, Sample Data, Slide-over): a view of its own,
// opened over the list it came from, for a file, one of Ziffr's own Packs and a Pack from the Marketplace, on the Packs
// page, and the first screen of a guided set-up, which brings its own button.
// In this order: name and one sentence, the dashboard drawn with Sample Data, "Use this Starter Kit" (or "Add to my
// Workspace" where there is nothing to set up) with everything to confirm first, the guide closed behind "How it
// works", then what the Pack brings.
// Everything in a Pack is shown as text or drawn by Ziffr's own renderer; its only links are its listing's, shown as
// plain links that tell the site nothing. The button only asks: the core checks the file, who installs and every
// confirmation again.
import { PartnerPrice } from "./partner-offer";
import { CALCULATION_NOTE_LABEL } from "@ziffr/core/calculation-note";
import { OTHER_NAMES_LABEL } from "@ziffr/core/other-names";
import { useMemo, useState, useTransition } from "react";
import { ArrowLeft, Flag, Package, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { shown } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { hasPackGuide, PackGuideView } from "@/components/pack-guide";
import { PackNumbersView } from "@/components/pack-numbers";
import { setsUp } from "@/app/use-pack/paths";
import { PackStepsPreview } from "@/app/use-pack/next-steps";
import { DashboardTemplatePreview, PackWidgetPreview, Preview } from "@/components/preview";
import { useSlideOver } from "@/components/slide-over-host";
import { useBoxSize } from "@/views/use-box-size";
import { packSample } from "@ziffr/core/pack-sample";
import { sampleDesignWidget } from "@ziffr/core/design-files";
import { sampleCanvasData } from "@ziffr/core/sample-data";
import { UNSIGNED_WARNING as UNSIGNED } from "@ziffr/core/pack";
import type { PackPreview, PackPreviewItem } from "@ziffr/core/packs";
import type { NumberStyle } from "@ziffr/core/number-style";
import { checkedByPublisher } from "./made-for-words";
import { PackLogo, Publisher } from "./pack-logo";
import { PackPeopleList } from "./pack-people";
import { NativeCheckbox } from "@/components/ui/native-checkbox";

/** What each kind of item in a Pack is called. */
export const KIND_LABEL: Record<PackPreviewItem["kind"], string> = { metric: "Metric Catalog entries", dashboard: "Dashboard Templates", widget: "Widget Templates", deck: "Deck Templates", workflow: "Workflow Templates", view: "View Designs", theme: "Themes", look: "App Looks" };
/** The order the kinds are listed in. */
export const ORDER: PackPreviewItem["kind"][] = ["metric", "dashboard", "widget", "deck", "workflow", "view", "theme", "look"];

// Narrower than this, a whole dashboard drawn to scale cannot be read: its first widgets are shown one below the other.
const SCALED_FROM = 520;
const STACKED_WIDGETS = 3;
// The width of a drawing in the list of items, and what its card takes of the room around it.
const ITEM_WIDTH = 300;
const ITEM_FRAME = 34;

/** What the person ticked before adding the Pack. */
type PackConfirmed = { unsigned: boolean; assistantTexts: boolean; terms?: string };

/** What a guided set-up puts into the Preview in place of its own parts. */
export type PackUse = {
  /** What is drawn instead of the first Dashboard Template, and that template's key when it draws one. Left out, the
   * Preview draws that template itself. */
  drawing?: React.ReactNode; drawn?: string;
  /** The words under the Preview's own drawing, where the usual ones do not fit. */
  caption?: string;
  /** "Use this Starter Kit" and what stands with it, in place of the view's own button and confirmations. */
  actions: React.ReactNode;
};

type ViewProps = { preview: PackPreview; viewer: string; numberStyle: NumberStyle };
type InstallProps = ViewProps & {
  /** Installs the Pack and says so; throws when it is not installed, and the view then stays open. */
  install: (confirmed: PackConfirmed) => Promise<void>;
  /** Set for a Kit Offer (GLOSSARY: Kit Offer): who sent it, and what comes with it, shown above the button. There is
   * no list behind such a view, so its second button says Cancel. */
  offer?: { from: string; with?: React.ReactNode };
};

// Each opening is a view of its own: a tick given for one Preview never carries over to the next.
let openings = 0;

/** Opens a Pack's Preview in the side panel, over the list; `title` and `description` replace the panel's usual ones. */
export function useOpenPackPreview(): (view: InstallProps & { title?: string; description?: string }) => void {
  const panel = useSlideOver();
  return ({ title = "Preview", description = "Drawn with Sample Data. Nothing is added until you press the button below.", ...view }) =>
    panel.open({ title, description, wide: true, content: <PackPreviewView key={++openings} {...view} /> });
}

/** A Pack before it is installed, as the side panel shows it. A file from the Marketplace whose signature held needs no
 * warning about where it came from. `draft` is a publisher looking at their own Pack Draft: no one vouches for it yet,
 * and what it brings and its words for assistants are shown open. */
export function PackPreviewView({ preview, viewer, numberStyle, install, offer, use, draft = false }: ViewProps & { draft?: boolean } & ({ install: InstallProps["install"]; offer?: InstallProps["offer"]; use?: never } | { use: PackUse; install?: never; offer?: never })) {
  const panel = useSlideOver();
  const [okUnsigned, setOkUnsigned] = useState(false);
  const [okAssistant, setOkAssistant] = useState(false);
  const [okTerms, setOkTerms] = useState(false);
  const [pending, start] = useTransition();
  const [box, { w }] = useBoxSize<HTMLDivElement>();
  const own = useMemo(() => packSample(preview.sample.pack, preview.sample.metrics), [preview.sample]);
  const dashboard = preview.items.find((i) => i.kind === "dashboard");
  // A set-up may bring a drawing of its own; every other view draws the first dashboard.
  const theirs = use?.drawing !== undefined;
  const ready = !preview.blocked && (okUnsigned || !preview.unsigned) && (okAssistant || !preview.assistantTexts.length) && (okTerms || !preview.terms);
  const press = () => start(async () => {
    const view = box.current;
    try {
      await install!({ unsigned: okUnsigned, assistantTexts: okAssistant, terms: okTerms ? preview.terms?.mark : undefined });
      // Only this view goes back: one the person has left meanwhile must not close what they opened since.
      if (view?.isConnected) panel.back();
    } catch (e) {
      toast.error("Not added", { description: shown(e) });
    }
  });
  const { manifest } = preview;
  return (
    <div ref={box} className="phone-fields @container space-y-4 pb-2 text-sm">
      <div className="break-words">
        {/* A guided set-up names the Pack in its own heading, above. */}
        {!use && (
          <>
            <h3 className="flex flex-wrap items-center gap-2 text-base font-semibold"><Package aria-hidden className="size-4 shrink-0" /> {manifest.name} <span className="fig text-sm font-normal text-muted-foreground">{manifest.version}</span></h3>
            <p className="mb-2 text-muted-foreground">{manifest.summary}</p>
          </>
        )}
        {/* The publisher reads the sentence they wrote; the name heads their draft's page. */}
        {use && draft && <p className="mb-2">{manifest.summary}</p>}
        {draft
          ? <div className="flex flex-wrap items-center gap-3"><PackLogo src={preview.logo} author={manifest.author.name} /><p>by {manifest.author.name}</p></div>
          : <Publisher author={manifest.author.name} logo={preview.logo} id={manifest.id} signed={!preview.unsigned} fromMarketplace={preview.source === "marketplace"} included={preview.source === "included"} reviewed={preview.reviewed} sentBy={offer?.from} />}
      </div>
      {theirs ? use!.drawing : dashboard && (
        <figure className="space-y-1.5">
          <figcaption className="text-xs text-muted-foreground">{use?.caption ?? <>The dashboard &ldquo;{dashboard.name}&rdquo;, drawn with Sample Data.</>}</figcaption>
          <DashboardTemplatePreview template={dashboard} viewer={viewer} numberStyle={numberStyle} width={w || undefined} pack={own} stacked={w > 0 && w < SCALED_FROM ? STACKED_WIDGETS : undefined} />
        </figure>
      )}
      {use?.actions}
      <div className="space-y-3 break-words">
        {/* A signed file needs no word about its checks: only what needs attention is said. */}
        {/* A Kit Offer says it beside the sender's name already. */}
        {!draft && !offer && preview.unsigned && <p className="flex items-start gap-2 rounded-[var(--radius-control)] bg-muted p-2.5"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> {UNSIGNED}</p>}
        {(!use || draft) && preview.assistantTexts.length > 0 && (
          <div className="rounded-[var(--radius-control)] border border-input p-2.5">
            <p className="font-medium">Words aimed at AI assistants</p>
            <p className="text-xs text-muted-foreground">These texts read like instructions to an assistant. Assistants connected to this Workspace read Metric descriptions; they can do only what their key allows, but read these before you add it.</p>
            <ul className="mt-1 space-y-1 text-xs">{preview.assistantTexts.map((t) => <li key={t.path}><code>{t.path}</code>: &ldquo;{t.text}&rdquo;</li>)}</ul>
          </div>
        )}
        {!use && (
          <>
            {offer?.with}
            {preview.terms && !preview.blocked && <PartnerPrice terms={preview.terms} checked={okTerms} onChange={setOkTerms} />}
            {preview.blocked ? <p role="alert" className="font-medium">{preview.blocked}</p> : (
              <div className="space-y-2">
                {preview.unsigned && <label className="flex items-start gap-2"><NativeCheckbox checked={okUnsigned} onChange={(e) => setOkUnsigned(e.target.checked)} className="mt-0.5" /> I add a file the Marketplace did not check.</label>}
                {preview.assistantTexts.length > 0 && <label className="flex items-start gap-2"><NativeCheckbox checked={okAssistant} onChange={(e) => setOkAssistant(e.target.checked)} className="mt-0.5" /> I read the words aimed at assistants.</label>}
              </div>
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button variant="outline" className="max-sm:h-11" onClick={panel.back}>{offer ? "Cancel" : <><ArrowLeft aria-hidden /> Back to the list</>}</Button>
              <Button className="max-sm:h-11" disabled={!ready || pending} onClick={press}>{setsUp(preview.items.map((i) => i.kind)) ? "Use this Starter Kit" : "Add to my Workspace"}</Button>
            </div>
          </>
        )}
        <p className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground max-md:[&_a]:inline-flex max-md:[&_a]:min-h-11 max-md:[&_a]:min-w-11 max-md:[&_a]:items-center">
          <span>Under {manifest.license}.</span>
          {manifest.madeFor && <span>{checkedByPublisher(manifest.madeFor)}</span>}
          <ListingLink href={manifest.listing?.homepage} unsigned={preview.unsigned}>Its page</ListingLink>
          {preview.report && <ReportLink href={preview.report} name={manifest.name} />}
        </p>
      </div>
      {manifest.setUp?.next?.length ? <PackStepsPreview steps={manifest.setUp.next} closed={Boolean(use) && !draft} /> : null}
      {manifest.guide && hasPackGuide(manifest.guide) && (
        <details className="break-words">
          <summary className="cursor-pointer py-3 font-medium">How it works</summary>
          <PackGuideView guide={manifest.guide} author={manifest.author.name} />
        </details>
      )}
      {preview.recipesNote && <p className="text-sm">Its Analysis Recipes, and what draws them, are left out here. {preview.recipesNote}</p>}
      <Brings closed={Boolean(use) && !draft} count={preview.items.length}>
        <PackNumbersView overview={preview.overview} />
        {preview.people && <PackPeopleList people={preview.people} />}
            {!!preview.manifest.hierarchies?.length && (
              <div>
                <h4 className="mb-1.5 text-xs font-medium">Hierarchies <span className="fig text-muted-foreground">{preview.manifest.hierarchies.length}</span></h4>
                <ul className="list-disc pl-5">
                  {preview.manifest.hierarchies.map((h) => <li key={h.key} className="break-words">{h.name} <span className="text-xs text-muted-foreground">{h.items.length} Item{h.items.length === 1 ? "" : "s"}{h.numbers.length ? `, with ${h.numbers.map((n) => n.name).join(", ")}` : ""}</span></li>)}
                </ul>
                <p className="text-xs text-muted-foreground">{preview.hierarchiesNote ? `Left out here. ${preview.hierarchiesNote}` : "Made at Set up, not at install."}</p>
              </div>
            )}
        <PackItems items={preview.items} drawn={theirs ? use!.drawn : dashboard?.key} pack={own} viewer={viewer} numberStyle={numberStyle} width={w ? Math.min(ITEM_WIDTH, w - ITEM_FRAME) : ITEM_WIDTH} />
      </Brings>
    </div>
  );
}

/** What the Pack brings: open on the Preview, closed behind its heading in a guided set-up, which is about the few
 * questions. */
function Brings({ closed, count, children }: { closed: boolean; count: number; children: React.ReactNode }) {
  const heading = <>What it brings <span className="fig font-normal text-muted-foreground">{count} item{count === 1 ? "" : "s"}</span></>;
  if (closed) {
    return (
      <details className="border-t border-border">
        <summary className="cursor-pointer py-3 font-medium">{heading}</summary>
        <div className="space-y-4">{children}</div>
      </details>
    );
  }
  return (
    <section aria-label="What it brings" className="space-y-4 border-t border-border pt-4">
      <h3 className="font-semibold">{heading}</h3>
      {children}
    </section>
  );
}

/** "Report this Pack": opens the Marketplace's report form in a new tab, which learns nothing of where the person came
 * from; Ziffr's server sends nothing. The address is built by the core from checked parts. */
export function ReportLink({ href, name }: { href: string; name: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" aria-label={`Report this Starter Kit, ${name}, on the Marketplace (opens a new tab)`} className="inline-flex min-h-9 items-center gap-1 text-xs underline max-md:min-h-11">
      <Flag aria-hidden className="size-3" /> Report this Starter Kit
    </a>
  );
}

/** A listing's address as a plain link: https only, and the site learns nothing of where the person came from. A
 * link of a Pack nobody signed names its host and says so, so it never passes for one of Ziffr's own. */
export function ListingLink({ href, children, unsigned = false }: { href?: string; children: React.ReactNode; unsigned?: boolean }) {
  if (!href || !href.startsWith("https://")) return null;
  let host = "";
  try { host = new URL(href).host; } catch { return null; }
  return (
    <span>
      <a href={href} target="_blank" rel="noopener noreferrer nofollow ugc" className="inline-flex min-h-11 min-w-11 items-center underline sm:min-h-0 sm:min-w-0">{children}</a>
      {unsigned && <span className="text-muted-foreground"> ({host}, given by the Starter Kit, not checked by the Marketplace)</span>}
    </span>
  );
}

/** Every item of a Pack before it is installed: templates and designs drawn with Sample Data, the rest as text. The
 * dashboard already `drawn` above is only named. */
export function PackItems({ items, drawn, pack, viewer, numberStyle, width }: { items: PackPreviewItem[]; drawn?: string; pack: ReturnType<typeof packSample>; viewer: string; numberStyle: NumberStyle; width: number }) {
  const data = useMemo(() => sampleCanvasData(viewer, numberStyle), [viewer, numberStyle]);
  return (
    <div className="space-y-4">
      {ORDER.map((kind) => {
        const of = items.filter((i) => i.kind === kind);
        if (!of.length) return null;
        return (
          <div key={kind}>
            <h4 className="mb-1.5 text-xs font-medium">{KIND_LABEL[kind]} <span className="fig text-muted-foreground">{of.length}</span></h4>
            <ul className="grid gap-3 @2xl:grid-cols-2">
              {of.map((i) => (
                <li key={i.key} className="min-w-0 rounded-[var(--radius-control)] border border-input p-2.5">
                  {i.kind === "dashboard" && i.key !== drawn && <div className="mb-2 overflow-hidden rounded bg-[var(--muted)] p-1.5"><DashboardTemplatePreview template={i} viewer={viewer} numberStyle={numberStyle} width={width - 12} pack={pack} /></div>}
                  {i.kind === "widget" && <div className="mb-2 overflow-hidden rounded bg-[var(--muted)] p-1.5"><PackWidgetPreview template={i} viewer={viewer} numberStyle={numberStyle} width={width - 12} pack={pack} /></div>}
                  {i.kind === "view" && <div className="mb-2"><Preview widget={sampleDesignWidget(i.body)} data={data} size={i.body.size} width={width} sample /></div>}
                  {i.kind === "theme" && <div className="mb-2 flex gap-1" aria-hidden>{[i.tokens.canvas, i.tokens.surface, i.tokens.ink, i.tokens.accent, ...i.tokens.data].map((c, k) => <span key={k} className="size-5 rounded-sm border border-input" style={{ background: /^#[0-9a-fA-F]{6}$/.test(c) ? c : "transparent" }} />)}</div>}
                  {i.kind === "look" && i.look && <LookSwatches look={i.look} />}
                  <div className="break-words">
                    <p className="font-medium">{i.name}</p>
                    {"description" in i && i.description && <p className="text-xs text-muted-foreground">{i.description}</p>}
                    {i.kind === "metric" && i.calculationNote && <p className="text-xs text-muted-foreground"><span className="font-medium">{CALCULATION_NOTE_LABEL}:</span> {i.calculationNote}</p>}
                    {i.kind === "metric" && (i.otherNames ?? []).length > 0 && <p className="text-xs text-muted-foreground"><span className="font-medium">{OTHER_NAMES_LABEL}:</span> {(i.otherNames ?? []).join(", ")}</p>}
                    <p className="text-xs text-muted-foreground">{detail(i)}</p>
                    {i.kind === "metric" && i.hidden && <p className="text-xs text-muted-foreground">Starts hidden from lists. You find it under Hidden.</p>}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The colours a look sets, light above dark. Only plain hex colours are painted: the look is from a file. */
function LookSwatches({ look }: { look: { light: Record<string, string>; dark: Record<string, string> } }) {
  return (
    <div className="mb-2 space-y-1" aria-hidden>
      {[look.light, look.dark].map((vars, m) => <div key={m} className="flex flex-wrap gap-1">{Object.entries(vars ?? {}).filter(([, v]) => /^#[0-9a-fA-F]{6}$/.test(v)).slice(0, 10).map(([k, v]) => <span key={k} className="size-5 rounded-sm border border-input" style={{ background: v }} />)}</div>)}
    </div>
  );
}

const detail = (i: PackPreviewItem): string => {
  switch (i.kind) {
    case "metric": return `${i.total ? "A Total, " : i.derived ? "A Derived Metric, " : ""}by ${i.period}${i.unit ? `, in ${i.unit}` : ""}`;
    case "dashboard": return `${plural(i.body.widgets.length, "widget")}, ${plural(i.slots.length, "Slot")}`;
    case "widget": return `A widget of ${plural(i.slots.length, "Slot")}`;
    case "deck": return `${plural(i.slides, "slide")}, ${plural(i.slots.length, "Slot")}`;
    case "workflow": return `Due ${i.body.dueWorkingDays ? `${plural(i.body.dueWorkingDays, "working day")} after the period` : "on the last day of the period"}, ${plural(i.body.steps.length, "step")}`;
    case "view": return `A View Design of ${plural(i.body.slots.length, "Slot")}`;
    case "look": return i.skipped ? `Not added: ${i.skipped}` : "An App Look: added to the saved looks, not applied";
    case "theme": return i.logo ? "A Theme: colours, fonts and slides, with the Starter Kit’s logo" : "A Theme: colours, fonts and slides, no logo";
  }
};
