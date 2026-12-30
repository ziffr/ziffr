"use client";
// Ziffr's own Packs on the Packs page (spec 0052, ticket 4; GLOSSARY: Pack, Preview, Sample Data): the Packs that come
// with Ziffr, each a card with a picture drawn with Sample Data and "Use this Starter Kit", which opens the guided set-up at its preview (spec 0068).
// A Pack with nothing to set up opens its Preview here and is added from it. The browser names a Pack only by its
// id; the core looks it up in the list that comes with Ziffr, so no file and no Marketplace is needed.
import { useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Button, buttonVariants } from "@/components/ui/button";
import { installIncludedPackFile, readIncludedPackFile, readIncludedUpdatePlan, updateIncludedPackFile } from "@/app/pack-actions";
import type { IncludedPackCard } from "@ziffr/core/included-pack-cards";
import type { NumberStyle } from "@ziffr/core/number-style";
import { PackUpdate } from "./marketplace";
import { useOpenPackPreview } from "./preview-view";
import { useAfterInstall } from "./after-install";
import { CardTitle, InstalledMark, PublisherName } from "./marketplace-card";
import { KIT_CARD, KIT_COVER, KIT_GRID } from "./card-shape";
import { KitTags } from "./kit-tags";
import { KitThumbnail } from "./kit-thumb";
import { CONNECT_GITHUB, GITHUB_KIT_ID, packSetUpPath, setsUp } from "@/app/use-pack/paths";

const KIND: Record<IncludedPackCard["brings"][number]["kind"], [string, string]> = {
  metric: ["Metric", "Metrics"], dashboard: ["dashboard", "dashboards"], deck: ["deck", "decks"], workflow: ["Workflow", "Workflows"],
  widget: ["widget", "widgets"], view: ["View Design", "View Designs"], recipe: ["Analysis Recipe", "Analysis Recipes"], theme: ["Theme", "Themes"], look: ["App Look", "App Looks"],
};
// The most common kinds of work first. The page's order only: First Steps ranks by its own (included-pack-order.ts).
const SHOWN_ORDER = ["sales-forecast", "board-meeting", "finance", "sales", "saas-metrics", "online-shop", "people",
  "customer-support", "fulfilment", "agency", "sports-club", "github-repository", "workspace-usage", "ziffr-operations"];
const short = (id: string) => id.slice(id.indexOf("/") + 1);
/** Where a kit stands in the page's own order, the most common kinds of work first. */
export const place = (id: string) => { const i = SHOWN_ORDER.indexOf(short(id)); return i < 0 ? SHOWN_ORDER.length : i; };

const counted = (b: IncludedPackCard["brings"][number]) => `${b.count} ${KIND[b.kind][b.count === 1 ? 0 : 1]}`;

// Above the stretched link of another card part, filled, as the way into the GitHub connection.
const CONNECT = buttonVariants({ className: "relative z-20 mt-2 h-11 w-full" });

// The card's one action, stretched over all of it. Not `Button`: its press-down shift would shrink the stretched area.
const USE = "inline-flex h-auto min-h-11 max-w-full items-center self-start px-0 text-left text-sm font-medium whitespace-normal text-primary underline-offset-4 hover:underline after:absolute after:inset-0 after:z-10";

/** The cards of Ziffr's own Packs: a picture of what each gives, and the way to use it or add it. */
export function IncludedPacks({ packs, viewer, numberStyle, heart }: { /** In the order to list them. */ packs: IncludedPackCard[]; viewer: string; numberStyle: NumberStyle; /** The Favourite button of one kit. */ heart?: (id: string, name: string) => React.ReactNode }) {
  const added = useAfterInstall();
  const openPreview = useOpenPackPreview();
  const [pending, start] = useTransition();
  const preview = (id: string) => start(async () => {
    try {
      const res = unwrap(await readIncludedPackFile(id));
      if (!res.ok) throw new Error(`This Starter Kit cannot be installed: ${res.problems[0]?.message ?? ""}`);
      openPreview({
        preview: res.preview, viewer, numberStyle,
        install: async ({ assistantTexts }) => {
          added(unwrap(await installIncludedPackFile(id, { assistantTexts })), res.preview);
        },
      });
    } catch (e) { toast.error("Not done", { description: shown(e) }); }
  });
  return (
    <section aria-labelledby="included-packs" className="space-y-3">
      <div>
        <h2 id="included-packs" className="text-sm font-medium">Ziffr&rsquo;s own Starter Kits</h2>
        <p className="text-sm text-muted-foreground">Preview with sample data. Nothing is sent until you confirm.</p>
      </div>
      <ul className={KIT_GRID}>
        {packs.map((p, i) => (
          <li key={p.id} className={KIT_CARD}>
            {/* A picture only: nothing in it is read out, focused or pressed. */}
            <div aria-hidden inert className={`${KIT_COVER} [&>div]:h-full [&>div]:border-b-0`}>
              <KitThumbnail thumb={p.thumb} turn={i} numberStyle={numberStyle} />
            </div>
            <CardTitle name={p.name} heart={heart?.(p.id, p.name)} />
            <p className="mt-0.5 text-[0.8125rem] text-muted-foreground"><PublisherName listing={{ author: "Ziffr" }} kit={p.about} /></p>
            <p className="mt-1 truncate text-[0.8125rem] text-muted-foreground">{p.line ?? p.summary}</p>
            <KitTags tags={p.tags} className="mt-1.5" />
            {p.installed && <div className="mt-1.5"><InstalledMark /></div>}
            {/* The GitHub kit is connected rather than set up, also once it is added. */}
            {p.id === GITHUB_KIT_ID ? <a href={CONNECT_GITHUB} className={CONNECT}>Connect your repository</a>
              : p.installed ? null
              : setsUp(p.brings.map((b) => b.kind))
                // The guided set-up is loaded as a whole page; its first screen is the preview.
                ? <a href={packSetUpPath(p.id)} className={USE}>Use this Starter Kit<span className="sr-only">: {p.name}</span></a>
                : <Button type="button" variant="link" aria-haspopup="dialog" aria-disabled={pending || undefined} className={`${USE} aria-disabled:opacity-50`} onClick={() => { if (!pending) preview(p.id); }}>Preview with Sample Data<span className="sr-only">: {p.name}</span></Button>}
            {/* Above the stretched action, so that it opens here. */}
            <details className="relative z-20 self-start">
              <summary className="flex min-h-11 cursor-pointer items-center text-xs text-muted-foreground hover:text-foreground">What&rsquo;s inside<span className="sr-only">: {p.name}</span></summary>
              <div className="space-y-1 pb-2 text-xs text-muted-foreground">
                <p>{p.summary}</p>
                <p>{p.brings.map(counted).join(", ")}</p>
                {p.needsOwner && <p>Holds App Content: an Owner installs it.</p>}
                <p>{p.installed ? `Installed, version ${p.installed.version}.` : `Version ${p.version}`}</p>
              </div>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "Version … comes with this Ziffr" on an installed one of Ziffr's own Packs, and updating to it after seeing what changes. */
export function IncludedUpdate({ installId, name, version }: { installId: number; name: string; version: string }) {
  return <PackUpdate name={name} version={version} button={`Version ${version} comes with this Ziffr…`} from="One of Ziffr’s own Starter Kits: it comes with this version of Ziffr." read={() => readIncludedUpdatePlan(installId)} apply={(c) => updateIncludedPackFile(installId, c)} />;
}
