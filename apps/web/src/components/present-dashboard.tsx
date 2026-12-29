"use client";
// Present mode (dashboards): the dashboard in its theme on the whole screen, without the Pool or menus.
// Overview keeps the layout on wide screens and stacks in reading order on narrow ones;
// one at a time walks through the widgets with arrow keys or swipes.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, LayoutGrid, Maximize, Minimize, Square, X } from "lucide-react";
import { ThemeScope } from "@/components/theme-scope";
import { WidgetFrame } from "@/components/widget-frame";
import { WidgetsJudgementLine } from "@/components/judgement-line";
import { frameTitle } from "@/components/read-only-frame";
import { OpenLarge } from "@/components/open-large";
import { widgetMetrics } from "@/views/widget-body";
import { themeDrawn } from "@ziffr/core/font-sets";
import { hasNotes, WidgetNotes } from "@/components/kept-notes";
import { isSection, sectionGroups } from "@ziffr/core/section-rules";
import { SectionBar } from "@/components/section-bar";
import { useFullscreen, useStepper } from "@/lib/use-stepper";
import type { DashboardAccess } from "@/lib/access";
import type { CanvasData, Widget } from "@ziffr/core/types";
import { cn } from "@/lib/utils";
import { BrandBar } from "@/components/brand-bar";
import { Button, buttonVariants } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import { MissingBox } from "@/components/missing-box";
import type { MissingShown } from "@ziffr/core/missing-rules";
import type { ThemeLook } from "@ziffr/core/theme-look";

/** A grid row taller than this (in px) would stretch the tiles: the overview then fits more tiles per row instead. */
const MOST_ROW_PX = 120;
/** Room the header and the gaps take on a wide screen: the same figure the overview's row height subtracts. */
const CHROME_PX = 88;

/** The height of the window, or null before the page is in the browser (and so for the first render). */
function useWindowHeight(): number | null {
  const [h, setH] = useState<number | null>(null);
  useEffect(() => {
    const read = () => setH(window.innerHeight);
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  return h;
}

/** publicNote: seen through a View Link: read-only cards, no way back into the app, and when the numbers are from. `brand`: the Workspace's logo or name in the Theme's accent (ticket #542). */
export function PresentDashboard({ dashboard, data, widgets, start, single, publicNote, brand, snapshot }: { dashboard: Pick<DashboardAccess, "id" | "name" | "theme_id" | "font_set">; data: CanvasData; widgets: Widget[]; start: number; /** Open in One at a time (a tap on a Widget on the dashboard, #826): Close and Escape then go Back, to the same place. */ single?: boolean; publicNote?: string; brand?: ThemeLook; /** A Snapshot as slides (spec 0139): read-only, back to its page, its title, and what was missing as the last slide. */ snapshot?: { id: number; title: string; missing: MissingShown | null } }) {
  const pub = publicNote !== undefined;
  const router = useRouter();
  const still = pub || snapshot !== undefined;
  const back = `/dashboards/${dashboard.id}${snapshot ? `/snapshots/${snapshot.id}` : ""}`;
  const ordered = [...widgets].sort((a, b) => a.y - b.y || a.x - b.x);
  // One at a time walks through the cards; the heading of their Section stands above them. Nothing is folded here.
  const cards = ordered.filter((w) => !isSection(w));
  const missing = snapshot?.missing?.lines.length ? snapshot.missing : null;
  const count = cards.length + (missing ? 1 : 0);
  const [mode, setMode] = useState<"overview" | "single">(count > 0 && (single || start || snapshot) ? "single" : "overview");
  const leave = () => (single ? router.back() : router.push(back));
  const step = useStepper(count, start, pub ? undefined : leave);
  const full = useFullscreen();
  const heading = cards[step.i] && sectionGroups(ordered).find((g) => g.cards.includes(cards[step.i]))?.bar?.title;
  const rows = Math.max(1, ...ordered.map((w) => w.y + w.h));
  const theme = themeDrawn(data, dashboard);
  // When the rows would share so much height that tiles stretch (a sparse dashboard on a big screen), the tiles keep a
  // sensible shape and more of them sit in each row (ticket #784).
  const height = useWindowHeight();
  const sparse = height !== null && (height - CHROME_PX - (rows - 1) * 16) / rows > MOST_ROW_PX;

  return (
    <ThemeScope theme={theme} scheme={still ? "designed" : "follow"} className="desk fixed inset-0 z-[var(--z-modal)] flex flex-col overflow-hidden">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-3 pb-2 max-sm:gap-x-1 sm:px-6">
        {brand && <BrandBar look={brand} compact />}
        <h1 className="min-w-0 flex-1 truncate font-[family-name:var(--font-heading)] text-[length:clamp(1.1rem,2.2vw,1.6rem)] font-semibold tracking-[-0.02em]">{dashboard.name}{snapshot && <span className="block truncate text-xs font-normal tracking-normal text-[var(--muted-foreground)]">{snapshot.title}</span>}</h1>
        <div role="group" aria-label="View" className="flex gap-0.5 rounded-[var(--radius-control)] border border-[var(--border)] p-0.5">
          {/* Two single toggles, not a toggle group: each stays a Tab stop, and the arrow keys go on stepping through the widgets. */}
          <Toggle aria-label="Overview" pressed={mode === "overview"} onPressedChange={() => setMode("overview")} className="gap-1.5 max-md:min-w-11"><LayoutGrid aria-hidden /> <span className="hidden sm:inline">Overview</span></Toggle>
          <Toggle aria-label="One at a time" pressed={mode === "single"} onPressedChange={() => setMode("single")} className="gap-1.5 max-md:min-w-11"><Square aria-hidden /> <span className="hidden sm:inline">One at a time</span></Toggle>
        </div>
        <Button type="button" variant="ghost" size="icon" onClick={full.toggle} aria-label={full.on ? "Leave full screen" : "Full screen"}>{full.on ? <Minimize aria-hidden /> : <Maximize aria-hidden />}</Button>
        {pub ? <span className="text-xs text-[var(--muted-foreground)]">{publicNote}</span> : <Link href={back} onClick={single ? (e) => { e.preventDefault(); router.back(); } : undefined} className={cn(buttonVariants({ variant: "ghost" }), "max-md:min-w-11")} aria-label="Stop presenting"><X aria-hidden /> <span className="hidden sm:inline">Close</span></Link>}
      </header>

      {(ordered.length === 0 && !missing) || (mode === "single" && !count) ? (
        // Nothing but headings has no card to show one at a time.
        <p className="m-auto text-sm text-[var(--muted-foreground)]">This dashboard is empty.</p>
      ) : mode === "overview" ? (
        <main
          className={cn("grid flex-1 auto-rows-auto grid-cols-1 content-start gap-4 overflow-y-auto px-4 pb-6 sm:grid-cols-2 sm:px-6", sparse ? "lg:grid-cols-[repeat(auto-fit,minmax(min(100%,24rem),1fr))]" : "lg:grid-cols-12 lg:auto-rows-[var(--row)]")}
          // On wide screens the rows share the height of the screen, so the whole dashboard fits without scrolling.
          style={{ "--row": `max(2.2rem, calc((100dvh - 5.5rem - ${(rows - 1) * 16}px) / ${rows}))` } as React.CSSProperties}
        >
          {ordered.map((w) => {
            if (isSection(w)) return <SectionBar key={w.id} section={w} widgets={ordered} data={data} className={cn("col-span-full h-auto min-h-11", !sparse && "lg:h-full lg:min-h-0 lg:[grid-row:var(--y)/span_1]")} style={{ "--y": w.y + 1 } as React.CSSProperties} />;
            const noted = hasNotes(w, data);
            const frame = <WidgetFrame widget={w} data={data} targets={[]} readOnly={still} noMaximise />;
            return (
            <OpenLarge
              key={w.id}
              title={frameTitle(w, widgetMetrics(w, data), data)}
              onOpen={() => { step.go(cards.indexOf(w)); setMode("single"); }}
              className={cn("h-[max(16rem,calc(var(--h)*2.4rem))] min-w-0 sm:[grid-column:span_var(--sm)]", sparse ? "lg:h-[clamp(14rem,calc(var(--h)*3.5rem),26rem)] lg:[grid-column:auto]" : "lg:h-auto lg:[grid-column:var(--x)/span_var(--w)] lg:[grid-row:var(--y)/span_var(--h)]", /* Stacked, a note is as tall as its words, and so is a card with notes under it. */ (w.template === "note" || noted) && "max-lg:h-auto")}
              style={{ "--x": w.x + 1, "--y": w.y + 1, "--w": w.w, "--h": w.h, "--sm": w.w >= 6 ? 2 : 1 } as React.CSSProperties}
            >
              {noted ? (
                // Stacked, the notes follow the card; in the wide grid the tile's height is fixed, so they share it and scroll.
                <div className="flex flex-col lg:h-full">
                  <div className="h-[max(16rem,calc(var(--h)*2.4rem))] lg:h-auto lg:min-h-0 lg:flex-1">{frame}</div>
                  <WidgetNotes widget={w} data={data} className="lg:max-h-[45%] lg:shrink-0 lg:overflow-y-auto" />
                </div>
              ) : frame}
            </OpenLarge>
            );
          })}
          {missing && <MissingBox missing={missing} data={data} className="col-span-full" />}
        </main>
      ) : (
        <main className="relative flex min-h-0 flex-1 flex-col px-3 pb-3 sm:px-6" {...step.swipe} style={{ touchAction: "pan-y" }}>
          {heading && <p className="mx-auto mb-1 w-full max-w-[min(100%,calc((100dvh-8rem)*1.9))] shrink-0 truncate text-sm font-medium text-[var(--muted-foreground)]">{heading}</p>}
          <div className="mx-auto min-h-0 w-full max-w-[min(100%,calc((100dvh-8rem)*1.9))] flex-1">
            {cards[step.i]
              ? (
                <div key={cards[step.i].id} className="flex h-full flex-col">
                  <div className="min-h-0 flex-1"><WidgetFrame widget={cards[step.i]} data={data} targets={[]} className="h-full" readOnly={still} noMaximise /></div>
                  <WidgetNotes widget={cards[step.i]} data={data} className="max-h-[40%] shrink-0 overflow-y-auto" />
                </div>
              )
              : <div className="h-full overflow-y-auto"><MissingBox missing={missing} data={data} className="p-6 text-base" /></div>}
          </div>
          <nav aria-label="Widgets" className="mt-2 flex items-center justify-center gap-3 text-sm">
            <Button type="button" variant="ghost" size="icon" onClick={step.prev} disabled={step.i === 0} aria-label="Previous"><ChevronLeft aria-hidden className="size-5" /></Button>
            <span className="fig min-w-14 text-center" aria-live="polite">{step.i + 1} / {count}</span>
            <Button type="button" variant="ghost" size="icon" onClick={step.next} disabled={step.i === count - 1} aria-label="Next"><ChevronRight aria-hidden className="size-5" /></Button>
          </nav>
        </main>
      )}
      <WidgetsJudgementLine widgets={ordered} className="px-4 pb-2 text-center sm:px-6" />
    </ThemeScope>
  );
}
