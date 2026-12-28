"use client";
// Ziffr's own Packs on the Packs page (spec 0052, ticket 4; GLOSSARY: Pack, Preview, Sample Data): the Packs that come
// with Ziffr, each a card with a picture drawn with Sample Data and "Use this Starter Kit", which opens the guided set-up at its preview (spec 0068).
// A Pack with nothing to set up opens its Preview here and is added from it. The browser names a Pack only by its
// id; the core looks it up in the list that comes with Ziffr, so no file and no Marketplace is needed.
import { useTransition } from "react";
import { toast } from "sonner";
import { Activity, Briefcase, GitBranch, Handshake, Hash, Landmark, LayoutDashboard, LifeBuoy, Package, Presentation, Repeat, Server, ShoppingBag, TrendingUp, Trophy, Truck, Users, Workflow, type LucideIcon } from "lucide-react";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { installIncludedPackFile, readIncludedPackFile, readIncludedUpdatePlan, updateIncludedPackFile } from "@/app/pack-actions";
import type { IncludedPackCard } from "@ziffr/core/included-pack-cards";
import type { NumberStyle } from "@ziffr/core/number-style";
import { PackUpdate } from "./marketplace";
import { useOpenPackPreview } from "./preview-view";
import { useAfterInstall } from "./after-install";
import { CARD_LIT, InstalledMark } from "./marketplace-card";
import { KitThumbnail } from "./kit-thumb";
import { KitFacts } from "./browse";
import { cn } from "@/lib/utils";
import { packSetUpPath, setsUp } from "@/app/use-pack/paths";

const KIND: Record<IncludedPackCard["brings"][number]["kind"], [string, string]> = {
  metric: ["Metric", "Metrics"], dashboard: ["dashboard", "dashboards"], deck: ["deck", "decks"], workflow: ["Workflow", "Workflows"],
  widget: ["widget", "widgets"], view: ["View Design", "View Designs"], recipe: ["Analysis Recipe", "Analysis Recipes"], theme: ["Theme", "Themes"], look: ["App Look", "App Looks"],
};
/** The kinds a card counts with an icon; the others are told under "What's inside". */
const COUNT_ICONS = { metric: Hash, dashboard: LayoutDashboard, deck: Presentation, workflow: Workflow } as const;

const ICONS: Record<string, LucideIcon> = {
  "saas-metrics": Repeat, "online-shop": ShoppingBag, agency: Briefcase, "sports-club": Trophy, "board-meeting": Presentation,
  sales: Handshake, "sales-forecast": TrendingUp, finance: Landmark, people: Users, "customer-support": LifeBuoy, fulfilment: Truck,
  "workspace-usage": Activity, "ziffr-operations": Server, "github-repository": GitBranch,
};
// The most common kinds of work first. The page's order only: First Steps ranks by its own (included-pack-order.ts).
const SHOWN_ORDER = ["sales-forecast", "board-meeting", "finance", "sales", "saas-metrics", "online-shop", "people",
  "customer-support", "fulfilment", "agency", "sports-club", "github-repository", "workspace-usage", "ziffr-operations"];
const short = (id: string) => id.slice(id.indexOf("/") + 1);
/** Where a kit stands in the page's own order, the most common kinds of work first. */
export const place = (id: string) => { const i = SHOWN_ORDER.indexOf(short(id)); return i < 0 ? SHOWN_ORDER.length : i; };

/** How many Metric names a card shows before "+n". */
const CHIPS = 3;

const counted = (b: IncludedPackCard["brings"][number]) => `${b.count} ${KIND[b.kind][b.count === 1 ? 0 : 1]}`;

// The card's one action, stretched over all of it. Not `Button`: its press-down shift would shrink the stretched area.
const USE = "inline-flex h-11 items-center justify-center rounded-[var(--radius-control)] bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90 after:absolute after:inset-0 after:z-10 sm:h-8";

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
      <div className="@container">
      <ul className="grid gap-3 @md:grid-cols-2 @3xl:grid-cols-3">
        {packs.map((p, i) => {
          const Icon = ICONS[short(p.id)] ?? Package;
          const metrics = p.brings.find((b) => b.kind === "metric");
          const chips = metrics?.names.slice(0, CHIPS) ?? [];
          return (
            <li key={p.id} className={cn("stock relative flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-card)] text-sm", !p.installed && CARD_LIT)}>
              {/* A picture only: nothing in it is read out, focused or pressed. */}
              <div aria-hidden inert>
                <KitThumbnail thumb={p.thumb} turn={i} numberStyle={numberStyle} />
              </div>
              <div className="flex flex-1 flex-col gap-1.5 p-2.5 sm:gap-2 sm:p-3">
                <div className="flex items-center gap-2">
                  <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-muted sm:size-9"><Icon className="size-4.5" /></span>
                  <h3 className="min-w-0 flex-1 text-base leading-snug font-medium [overflow-wrap:anywhere]">{p.name}</h3>
                  {p.installed && <InstalledMark />}
                  {heart?.(p.id, p.name)}
                </div>
                <p className="line-clamp-2 leading-snug text-muted-foreground">{p.line ?? p.summary}</p>
                <p className="text-xs text-muted-foreground">From Ziffr &middot; Free</p>
                <KitFacts kit={p.about} />
                {chips.length > 0 && (
                  <ul aria-label="Some of its Metrics" className="flex flex-wrap gap-1 max-sm:hidden">
                    {chips.map((n) => <li key={n} className="max-w-full truncate rounded-full border border-border px-2 py-0.5 text-xs">{n}</li>)}
                    {metrics!.count > chips.length && <li className="px-1 py-0.5 text-xs text-muted-foreground">+{metrics!.count - chips.length}<span className="sr-only"> more</span></li>}
                  </ul>
                )}
                <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 sm:gap-y-2 sm:pt-1">
                  <ul aria-label="What it brings" className="flex gap-3 text-xs text-muted-foreground">
                    {p.brings.map((b) => {
                      const CountIcon = COUNT_ICONS[b.kind as keyof typeof COUNT_ICONS];
                      return CountIcon && (
                        <li key={b.kind} title={counted(b)} className="flex items-center gap-1">
                          <CountIcon aria-hidden className="size-3.5" /><span aria-hidden className="fig">{b.count}</span><span className="sr-only">{counted(b)}</span>
                        </li>
                      );
                    })}
                  </ul>
                  {!p.installed && (setsUp(p.brings.map((b) => b.kind))
                    // The guided set-up is loaded as a whole page; its first screen is the preview.
                    ? <a href={packSetUpPath(p.id)} className={cn(USE, "ml-auto")}>Use this Starter Kit<span className="sr-only">: {p.name}</span></a>
                    : <Button type="button" aria-haspopup="dialog" aria-disabled={pending || undefined} className={cn(USE, "ml-auto aria-disabled:opacity-50")} onClick={() => { if (!pending) preview(p.id); }}>Preview with Sample Data<span className="sr-only">: {p.name}</span></Button>)}
                </div>
              </div>
              {/* Above the stretched action, so that it opens here. */}
              <details className="relative z-20 border-t border-border">
                <summary className="flex min-h-11 cursor-pointer items-center px-3 text-xs text-muted-foreground hover:text-foreground sm:min-h-9">What&rsquo;s inside<span className="sr-only">: {p.name}</span></summary>
                <div className="space-y-1 px-3 pb-3 text-xs text-muted-foreground">
                  <p>{p.summary}</p>
                  <p>{p.brings.map(counted).join(", ")}</p>
                  {p.needsOwner && <p>Holds App Content: an Owner installs it.</p>}
                  <p>{p.installed ? `Installed, version ${p.installed.version}.` : `Version ${p.version}`}</p>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
      </div>
    </section>
  );
}

/** "Version … comes with this Ziffr" on an installed one of Ziffr's own Packs, and updating to it after seeing what changes. */
export function IncludedUpdate({ installId, name, version }: { installId: number; name: string; version: string }) {
  return <PackUpdate name={name} version={version} button={`Version ${version} comes with this Ziffr…`} from="One of Ziffr’s own Starter Kits: it comes with this version of Ziffr." read={() => readIncludedUpdatePlan(installId)} apply={(c) => updateIncludedPackFile(installId, c)} />;
}
