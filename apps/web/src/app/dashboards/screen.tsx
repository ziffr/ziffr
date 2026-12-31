"use client";
import { asOfDay } from "@ziffr/core/provisional-words";
import { RecipeBudgetProvider } from "@/views/recipe-budget";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";
import { pickable } from "@ziffr/core/metric-row";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import ReactGridLayout, { useContainerWidth, type Layout } from "react-grid-layout";
import { BookOpen, Check, Eye, Home, Pin, LayoutDashboard, LayoutGrid, LayoutTemplate, MonitorPlay, Newspaper, Pencil, Plus, Presentation, Users, Rocket } from "lucide-react";
import { NewDashboardDialog } from "@/components/new-dashboard-dialog";
import { useDeleteDashboard } from "@/components/delete-dashboard-dialog";
import { SaveDashboardTemplateDialog } from "@/components/save-dashboard-template-dialog";
import type { DashboardTemplateSummary } from "@ziffr/core/dashboard-templates";
import { GridStage, scaledGrid, useAddWidget } from "@/components/dashboard-add";
import { fitGrid, FEW_WIDGETS, GRID, ONE_COLUMN_BELOW } from "@/lib/dashboard-grid";
import { WidgetFrame } from "@/components/widget-frame";
import { WidgetsJudgementLine } from "@/components/judgement-line";
import { frameTitle } from "@/components/read-only-frame";
import { OpenLarge } from "@/components/open-large";
import { LargerScreenNote } from "@/components/larger-screen-note";
import { widgetMetrics } from "@/views/widget-body";
import { largeHref } from "@/lib/open-large";
import { isSection, sectionLine } from "@ziffr/core/section-rules";
import { SectionBar } from "@/components/section-bar";
import { SectionMenu } from "@/components/section-menu";
import { useSectionGrid } from "@/lib/use-section-grid";
import { SeriesProvider, useCanvasSeries } from "@/canvas/series-store";
import { placeWidgetAsking } from "@/lib/place-consenting";
import { saveDashboardText, saveLayout, type DropSource } from "@/app/canvas-actions";
import { getDrag } from "@/lib/drag";
import { noteRows } from "@ziffr/core/note-widget";
import { noteTextOf } from "@/views/note-view";
import { TEMPLATES, DEFAULT_TEMPLATE, templateOf } from "@/views/templates";
import type { CanvasData, Share, Widget } from "@ziffr/core/types";
import type { DashboardAccess } from "@/lib/access";
import { cn } from "@/lib/utils";
import { DashboardStatusButton } from "@/components/dashboard-status";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { useSlotFill } from "@/components/slot-dialog";
import { useMetricSet } from "./metric-set";
import { RequestAccess } from "@/components/who-can-see";
import { ObjectToolbar, type MenuEntry } from "@/components/object-toolbar";
import { ThemeScope } from "@/components/theme-scope";
import { setDashboardFontSet, setDashboardTheme } from "@/app/theme-actions";
import { themeDrawn } from "@ziffr/core/font-sets";
import { themeFor } from "@ziffr/core/themes";
import { DashboardSwitcher } from "@/components/dashboard-switcher";
import { usePin } from "@/components/pinned-dashboards";
import { useDemoPrefs } from "@/components/demo-visit-prefs";
import { setHome } from "@/app/home-actions";
import { MakeDeckDialog } from "@/components/make-deck-dialog";
import { PrintDashboard, PrintFront } from "@/components/print-sheet";
import { DashboardReader } from "@/components/dashboard-reader";
import { FrontPageReading } from "@/components/front-page";
import type { FrontPage } from "@ziffr/core/front-page";
import { useSnapshotEntry } from "@/components/snapshot-menu";
import type { SnapshotSummary } from "@ziffr/core/snapshots";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { RecordActions } from "./record-actions";
import { WaitingContext } from "@/views/no-values-note";
import type { RecordingOffer } from "@ziffr/core/record-own-value";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { DashboardFromPack } from "@/components/dashboard-from-pack";
import { StartScreen } from "@/app/dashboards/start-screen";
import { comparesWhileViewing } from "@/lib/compare-while-viewing";
import { ExampleNote } from "@/app/dashboards/example-note";
import type { ExampleNote as Example, StartChoices } from "@ziffr/core/trial-example";

type Props = {
  data: CanvasData;
  /** The day it is in the Workspace (yyyy-mm-dd). */
  today: string;
  dashboards: DashboardAccess[];
  current: DashboardAccess | null;
  widgets: Widget[];
  saved: Widget[];
  shares: Share[];
  reveals?: Record<string, string[]>;
  /** A dashboard the viewer opened by link but may not see. */
  closed?: { id: number; owner: string } | null;
  /** The dashboard Home opens for this person (their choice, or the default), for the switcher's mark. */
  homeId: number | null;
  /** Whether the viewer pinned this dashboard to the sidebar. */
  pinned: boolean;
  /** In the demo, which saves nothing, the Pin button shows as off. */
  demo?: boolean;
  /** The Dashboard Templates a new dashboard can start from (empty for a Guest). */
  dashboardTemplates: DashboardTemplateSummary[];
  /** May start new dashboards (not a Guest). */
  canCreate: boolean;
  /** May invite people (Owners and Admins): the Share panel then offers to invite someone. */
  canInvite?: boolean;
  /** Shows the Read view (spec 0013): the introduction, then the widgets top to bottom. Else the grid. */
  reading?: boolean;
  /** Set where a drawn Metric holds a Provisional value (spec 0149). */
  provisionalLine?: { count: number; of: number; asOf: string; final: boolean };
  /** The Front page of this dashboard (spec 0074), when that is the reading shown. */
  front?: FrontPage | null;
  /** Whether this server offers the Front page as a third reading. */
  frontOffered?: boolean;
  /** Whether the desktop-only message of Edit mode offers "Send me the link" (not in the demo or to a Guest). */
  sendLink?: boolean;
  /** Where Promote leads, for an Owner with another Workspace to promote to. */
  promote?: string | null;
  /** The current dashboard's Snapshots the viewer may open (spec 0013). */
  snapshots?: SnapshotSummary[];
  /** The Workspace's name, for the heading of the printed page. */
  workspace?: string;
  /** The way to record a value, for the Metrics on this dashboard that have none yet and that the viewer submits. */
  offers?: Record<number, RecordingOffer>;
  /** The Metrics among the empty ones that wait for the first value from a Pack's Feed. */
  waiting?: number[];
  /** Home's start screen, when the person has nothing but an untouched example or nothing at all (#1292). */
  start?: StartChoices | null;
  /** What the current dashboard's line says when it is a trial's example. */
  example?: Example | null;
};

const sizeOf = (s: DropSource | null, saved: Widget[], templates: CanvasData["templates"]) => {
  if (!s) return TEMPLATES[DEFAULT_TEMPLATE].size;
  if (s.type === "widget") {
    const w = saved.find((x) => x.id === s.id);
    return w ? { w: w.w, h: w.h } : TEMPLATES[DEFAULT_TEMPLATE].size;
  }
  if (s.type === "spec") return templateOf({ template: s.template, settings: s.settings ?? {} }).size;
  if (s.type === "template") {
    const t = templates.find((x) => x.id === s.id);
    return t ? { w: t.w, h: t.h } : TEMPLATES[DEFAULT_TEMPLATE].size;
  }
  return TEMPLATES[DEFAULT_TEMPLATE].size;
};

/** The list of dashboards; without `all` the address opens the Main dashboard instead. */
const ALL_DASHBOARDS = "/dashboards?all=1";

/** The empty Dashboards screen: New dashboard and From a Pack… for whoever may create (spec 0080). */
function NoDashboards({ canCreate, onNew }: { canCreate: boolean; onNew: () => void }) {
  return (
    <Card>
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon"><LayoutDashboard aria-hidden /></EmptyMedia>
          <EmptyTitle>{canCreate ? "No dashboards yet" : "Nothing has been shared with you yet"}</EmptyTitle>
          <EmptyDescription>{canCreate ? "Dashboards show numbers side by side. Start from a Starter Kit or build one, or ask a colleague to share theirs with you." : "Ask whoever invited you."}</EmptyDescription>
        </EmptyHeader>
        {canCreate && <EmptyContent><Button onClick={onNew}>New dashboard</Button><DashboardFromPack /></EmptyContent>}
      </Empty>
    </Card>
  );
}

/** Whose the dashboard is and what the person may do with it. */
function RoleLine({ role, owner }: { role: DashboardAccess["role"]; owner?: string }) {
  if (role === "owner") return <span className="flex items-center gap-1.5"><Users aria-hidden className="size-4" /> Yours</span>;
  if (role === "editor") return <span className="flex items-center gap-1.5"><Pencil aria-hidden className="size-4" /> {owner} shared this with you as Editor</span>;
  return <span className="flex items-center gap-1.5"><Eye aria-hidden className="size-4" /> {owner} shared this with you as Viewer</span>;
}

/** Grid and Read, with the Front page where it is offered, are the first entries of the More menu, each a switch that shows
 * which view is on (spec 0080). */
/** "Promote…" for an Owner with another Workspace to promote to (spec 0136). */
function promoteEntries(href: string | null | undefined, go: (href: string) => void): MenuEntry[] {
  return href ? [{ label: "Promote…", icon: <Rocket aria-hidden />, onSelect: () => go(href) }] : [];
}
/** The ⋯ menu's "Make a deck…" for whoever may create (the same rule as before); on a phone the sheet has the button below instead. */
function makeDeckEntries(canCreate: boolean, open: () => void): MenuEntry[] {
  return canCreate ? [{ label: "Make a deck…", icon: <Presentation aria-hidden />, notInSheet: true, onSelect: open }] : [];
}

/** A visible button beside Present (dashboard -> deck is a main path); in the phone sheet it stands under Present and Edit. */
function MakeDeckButton({ show, onOpen }: { show: boolean; onOpen: () => void }) {
  return show ? <Button variant="outline" onClick={onOpen}><Presentation aria-hidden /> Make a deck</Button> : null;
}

function viewEntriesOf(id: number, v: { onlyReads: boolean; reading: boolean; front: boolean; frontOffered: boolean }, go: (href: string) => void): MenuEntry[] {
  const entry = (label: string, icon: React.ReactNode, href: string, on: boolean): MenuEntry => ({ label, icon, checked: on, onSelect: () => { if (!on) go(href); } });
  // On a phone the grid is one column in reading order, which is what Read shows: Grid and Read are no choice there
  // (notInSheet), so the sheet offers "Dashboard | Front page" where the Front page exists (phoneOnly: the menu has Grid and Read).
  return [
    { ...entry("Grid", <LayoutGrid aria-hidden />, `/dashboards/${id}`, !v.onlyReads), notInSheet: true },
    { ...entry("Read", <BookOpen aria-hidden />, `/dashboards/${id}?view=read`, v.reading), notInSheet: true },
    ...(v.frontOffered ? [{ ...entry("Dashboard", <LayoutGrid aria-hidden />, `/dashboards/${id}`, !v.front), phoneOnly: true }] : []),
    ...(v.frontOffered ? [entry("Front page", <Newspaper aria-hidden />, `/dashboards/${id}?view=front`, v.front)] : []),
  ];
}

const NO_OFFERS: Record<number, RecordingOffer> = {};

/** The Dashboards screen: the viewer's dashboards, the canvas of the current one and its Add widget panel. The page sends
 * the series of the widgets on it; widgets, editors and the panel fetch any other they need (ticket #125). */
/** The rows a Goals widget needs once it is one column wide: the desktop height is set for its half-width cards, and on a phone its
 * lists wrap and run longer, so the card would scroll inside itself (measured at 390 and 320 px). */
const PHONE_MIN_ROWS: Record<string, number> = { "goals-overview": 9, "goals-changes": 11, "goals-below-target": 12, "goals-check-ins": 11, "goals-then-now": 9, "goals-heatmap": 9 };

export function DashboardScreen(props: Props) {
  const { data: read, ensure } = useCanvasSeries(props.data);
  // A live page carries no day of its own, so give its widgets the Workspace's day (not the browser's UTC day): a Workspace west of UTC is a day behind UTC for part of the evening.
  const data = useMemo(() => (read.today || !props.today ? read : { ...read, today: props.today }), [read, props.today]);
  return <SeriesProvider ensure={ensure}><DashboardCanvas {...props} data={data} /></SeriesProvider>;
}

function DashboardCanvas({ provisionalLine, data, today, dashboards, current, widgets, saved, shares, reveals, closed, homeId, pinned, demo = false, canCreate, canInvite, dashboardTemplates, reading = false, front = null, frontOffered = false, snapshots = [], sendLink = false, promote, offers = NO_OFFERS, waiting, start: startChoices = null, example = null, workspace }: Props) {
  const router = useRouter();
  const [, start] = useTransition();
  // A refusal says why in a toast; anything unforeseen says only that it went wrong (lib/action-error.ts).
  const act = (f: () => Promise<unknown>, ok?: string, where?: { position: "bottom-left" }) => start(async () => {
    try { unwrap(await f()); if (ok) toast.success(ok, where); } catch (err) { toast.error("Not done", { description: shown(err) }); }
  });
  const { width, containerRef, mounted } = useContainerWidth();
  const editable = current?.role === "owner" || current?.role === "editor";
  // A dashboard opens to look at; its owner and Editors switch into editing, or open Add widget, on purpose. The core
  // checks every change either way.
  const [editing, setEditing] = useState(false);
  useEffect(() => setEditing(false), [current?.id]);
  // The Read view and the Front page only read; changes are made in the grid.
  const onlyReads = reading || !!front;
  const mayChange = editable && !onlyReads;
  const toLayout = (ws: Widget[]): Layout => ws.map((w) => ({ i: String(w.id), x: w.x, y: w.y, w: w.w, h: w.h, ...(isSection(w) ? { minW: 12, minH: 1, maxH: 1, isResizable: false } : { minW: 2, minH: 3 }) }));
  const [layout, setLayout] = useState<Layout>(toLayout(widgets));
  useEffect(() => setLayout(toLayout(widgets)), [widgets]);
  const sections = useSectionGrid(widgets, layout);
  const slotFill = useSlotFill(data, current);
  // The message stands on the left: on the right it would lie over the Add widget panel's buttons.
  const add = useAddWidget({ dashboardId: current?.id, mayChange, widgets, complete: slotFill.complete, put: (id, s, at) => act(() => placeWidgetAsking(id, s, at && sections.trueAt(at)), "Widget added", { position: "bottom-left" }) });
  // Beside the Add widget panel widgets can be moved too, to make room for the new one.
  const changing = mayChange && (editing || add.beside);
  const targets = dashboards.filter((d) => d.role !== "viewer");
  // Under 40rem the grid becomes one column in reading order, full width, not draggable. Beside the Add widget panel a
  // narrow one keeps its columns and is drawn smaller.
  const { gridWidth, scale } = fitGrid(width, add.beside);
  const narrow = mounted && gridWidth < ONE_COLUMN_BELOW;
  // A note is as high as its words need there, with room to write where it can be written; every other widget keeps its own.
  const rowsOf = (it: Layout[number]) => {
    const w = widgets.find((x) => String(x.id) === it.i);
    // A Section's line stands under its heading there, on a row of its own.
    if (w && isSection(w)) return sectionLine(w, sections.standing, data).length ? 2 : 1;
    if (w?.template !== "note") return Math.max(it.h, 5, (w && PHONE_MIN_ROWS[w.template]) || 0);
    const text = noteTextOf(w.settings);
    return noteRows(w.title, text, changing || (mayChange && !text));
  };
  const stacked: Layout = [...sections.drawn]
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .reduce<{ items: Layout; y: number }>((acc, it) => {
      const h = rowsOf(it);
      acc.items = [...acc.items, { ...it, x: 0, y: acc.y, w: 1, h }];
      acc.y += h;
      return acc;
    }, { items: [], y: 0 }).items;
  const people = Object.fromEntries(data.people.map((p) => [p.id, p]));

  const persist = (l: Layout) => {
    const items = l.filter((it) => it.i !== "__dropping-elem__").map(({ i, x, y, w, h }) => ({ i, x, y, w, h }));
    // The limits stay on: a grid drawn afresh from bare places would give a Section a resize handle over its menu.
    setLayout((was) => items.map((it) => ({ ...was.find((w) => w.i === it.i), ...it })));
    if (current && changing) act(() => saveLayout(current.id, items));
  };
  const grid = scaledGrid(scale, add.carrying === "card", () => sizeOf(getDrag(), saved, data.templates));
  const addCard = mayChange && widgets.length < FEW_WIDGETS ? { layout: narrow ? stacked : sections.drawn, oneColumn: narrow, first: widgets.length === 0, hidden: add.carrying !== null, onOpen: add.openAdd } : null;

  const viewEntries = current ? viewEntriesOf(current.id, { onlyReads, reading, front: !!front, frontOffered }, (href) => router.push(href)) : [];
  const snapshotEntry = useSnapshotEntry({ dashboardId: current?.id ?? 0, yearStart: data.yearStart, today, snapshots, canTake: editable && canCreate, auto: current?.role === "owner" ? { every: current.snapshot_every ?? null, waitDays: current.snapshot_wait_days ?? 5 } : null });
  const drawn = current ? themeDrawn(data, current) : undefined;
  const pin = usePin({ dashboardId: current?.id ?? 0, name: current?.name ?? "", pinned, demo });
  // Where visitors may change the demo, the Main dashboard is this visit's own, kept in the browser (demo-visit-prefs.tsx).
  const visit = useDemoPrefs();
  const homeShown = visit?.homeId ?? homeId;
  const mayCompare = comparesWhileViewing(mayChange, demo, !!visit);
  // Main dashboard is a switch: "Set as main dashboard ✓". It cannot be switched off here; choose another instead.
  const setMain = (c: DashboardAccess) => {
    if (c.id === homeShown) return;
    if (visit) { visit.setHome({ id: c.id, name: c.name }); toast.success(`${c.name} is your main dashboard`); return; }
    act(async () => { unwrap(await setHome(c.id)); toast.success(`${c.name} is your main dashboard`); router.refresh(); });
  };
  const mainEntry: MenuEntry = { label: "Set as main dashboard", icon: <Home aria-hidden />, checked: current?.id === homeShown, hint: current?.id === homeShown ? "Dashboards opens on this dashboard" : "Open Dashboards on this dashboard", onSelect: () => { if (current) setMain(current); } };
  const [newOpen, setNewOpen] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const del = useDeleteDashboard(current, demo);
  const [makingDeck, setMakingDeck] = useState(false);
  const metricSet = useMetricSet(current, mayChange, demo, data);
  const newDashboard = () => setNewOpen(true);

  return (
    <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-4", add.beside && "lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_21rem]")}>
      {slotFill.dialog}
      {metricSet.window}
      {snapshotEntry.dialogs}
      {newOpen && <NewDashboardDialog open onOpenChange={setNewOpen} templates={dashboardTemplates} metrics={pickable(data.metrics).map((m) => ({ id: m.id, name: m.name }))} tags={data.tags} viewer={data.viewer} numberStyle={data.numberStyle} />}
      {makingDeck && current && <MakeDeckDialog key={current.id} source={{ dashboardId: current.id, snapshots: snapshots.filter((s) => s.shownAt) }} onClose={() => setMakingDeck(false)} />}
      {del.dialog}
      {savingTemplate && current && <SaveDashboardTemplateDialog dashboardId={current.id} dashboardName={current.name} metricName={(id) => data.metrics.find((m) => m.id === id)?.name} onClose={() => setSavingTemplate(false)} />}
      <div className="min-w-0">
        <PrintDashboard current={current} front={front} workspace={workspace} date={today} widgets={widgets} data={data} theme={drawn} />

        {closed ? (
          <Card className="mx-auto max-w-md items-center px-(--card-spacing) py-8 text-center">
            <p className="font-medium">This dashboard isn&rsquo;t shared with you</p>
            <RequestAccess type="dashboard" id={closed.id} owner={closed.owner} />
          </Card>
        ) : !current && startChoices ? (
          <StartScreen choices={startChoices} />
        ) : !current ? (
          <NoDashboards canCreate={canCreate} onNew={newDashboard} />
        ) : (
          <>
            {/* Only while editing: looking at a dashboard is what a phone is good for. "Look at it" leaves Edit mode. */}
            {editing && mayChange && <LargerScreenNote key={current.id} path={`/dashboards/${current.id}`} send={sendLink} look={{ onLook: () => setEditing(false) }} />}
            <div data-no-print className="mb-4 flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <DashboardSwitcher current={current} dashboards={dashboards} homeId={homeShown} ownerName={(id) => people[id]?.name ?? ""} onNew={canCreate ? newDashboard : undefined} />
                  <Link href={ALL_DASHBOARDS} className="inline-flex min-h-11 items-center text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground md:min-h-0">All dashboards</Link>
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                  <RoleLine role={current.role} owner={people[current.owner_id]?.name} />
                </p>
                {provisionalLine && (
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm" data-provisional>
                    <span>{provisionalLine.final ? "Showing final numbers only." : `Includes provisional numbers: ${provisionalLine.count} of ${provisionalLine.of}, as of ${asOfDay(provisionalLine.asOf)}`}</span>
                    <Link href={`/dashboards/${current.id}${provisionalLine.final ? "" : "?numbers=final"}`} className="underline underline-offset-2 max-md:inline-flex max-md:min-h-11 max-md:items-center print:hidden">{provisionalLine.final ? "Show provisional numbers" : "Show final numbers only"}</Link>
                  </p>
                )}
                {editing && mayChange ? <DashboardText key={current.id} id={current.id} name={current.name} intro={current.intro ?? ""} /> : !reading && current.intro && <p className="mt-1 max-w-3xl whitespace-pre-line text-muted-foreground">{current.intro}</p>}
              </div>
              <ObjectToolbar
                type="dashboard"
                id={current.id}
                people={data.people}
                phone={<DashboardStatusButton key={current.id} dashboardId={current.id} />}
                share={current.role === "owner" ? { name: current.name, ownerId: current.owner_id, shares, groups: data.groups, reveals, canInvite } : null}
                viewLinks={current.role === "owner"}
                theme={editable ? { themes: data.themes, value: current.theme_id, onChange: (id) => setDashboardTheme(current.id, id), canAdd: data.canEditThemes } : null}
                fonts={editable ? { value: current.font_set ?? null, tokens: themeFor(data.themes, current.theme_id)?.tokens, teamDefault: data.teamFontSet, onChange: (key) => setDashboardFontSet(current.id, key) } : null}
                menu={[
                  ...viewEntries,
                  ...promoteEntries(promote, router.push),
                  ...(snapshotEntry.entry ? [snapshotEntry.entry] : []),
                  // Make a deck sits with the other entries that make something. On a phone the sheet shows it as a button under Present and Edit instead (notInSheet).
                  ...makeDeckEntries(canCreate, () => setTimeout(() => setMakingDeck(true), 0)),
                  ...metricSet.entries,
                  // Main dashboard and Pin are switches: "Set as main dashboard ✓", "Pin to sidebar ✓". The switcher's list shows them too. In the demo
                  // Pin shows as off and says why (#764), as the Pin button on the list does.
                  mainEntry,
                  { label: "Pin to sidebar", icon: <Pin aria-hidden />, checked: pin.demo ? false : pin.pinned, dimmed: pin.demo, hint: pin.label, onSelect: pin.onPress },
                  ...(canCreate ? [
                  ...(editable && widgets.length ? [{ label: "Save as template", icon: <LayoutTemplate aria-hidden />, onSelect: () => setSavingTemplate(true) }] : []),
                  ] : []),
                ]}
                after={del.after}
              >
                {/* Looking: Present and Edit. Editing: Add widget and Done (spec 0080). */}
                {editing && mayChange && <Button variant="outline" aria-expanded={add.open} aria-controls={add.beside ? "add-widget" : undefined} onClick={add.open ? add.close : add.openAdd}><Plus aria-hidden /> Add widget</Button>}
                {!editing && <Link href={`/dashboards/${current.id}/present`} className={buttonVariants({ variant: "outline" })}><MonitorPlay aria-hidden /> Present</Link>}
                <MakeDeckButton show={!editing && canCreate} onOpen={() => setMakingDeck(true)} />
                {editable && !onlyReads && (
                  <Button variant={editing ? "default" : "outline"} onClick={() => { setEditing(!editing); if (editing) add.close(); }} aria-pressed={editing}>
                    {editing ? <><Check aria-hidden /> Done</> : <><Pencil aria-hidden /> Edit</>}
                  </Button>
                )}
              </ObjectToolbar>
            </div>
            {example && <ExampleNote key={`example-${current.id}`} dashboardId={current.id} note={example} />}
            {/* The element whose width the grid is laid out by stays in place in both views: the width hook observes the element it
                first finds, so one that came and went with the Read view left the grid at the width of a removed node (0), and it
                came back as a narrow single column. It has no padding of its own, so its width is the grid's. */}
            {/* Without a Theme the widgets lie on the page itself: the grid's own padding is taken back, so their edges line up
                with the header and nothing frames them. A Theme brings its ground, drawn as a canvas with an edge. */}
            <div ref={containerRef} className={cn(!onlyReads && !drawn && "-mx-4 -mt-4")}>
            {front ? <PrintFront workspace={workspace} date={today}><FrontPageReading dashboard={{ id: current.id, name: current.name, intro: current.intro ?? "", theme_id: current.theme_id, font_set: current.font_set }} page={front} /></PrintFront> : reading ? <DashboardReader dashboard={{ id: current.id, name: current.name, intro: current.intro ?? "", theme_id: current.theme_id, font_set: current.font_set }} widgets={widgets} data={data} header={false} /> : (
            <ThemeScope theme={drawn} className={cn("relative min-h-[60vh] rounded-[var(--radius-card)]", drawn ? "desk" : changing && "outline-1 -outline-offset-8 outline-border outline-dashed")}>
              {widgets.length === 0 && !mayChange && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">This dashboard is empty.</div>
              )}
              {mounted && (
                <RecipeBudgetProvider data={data}>
                <WaitingContext value={new Set(waiting)}>
                <RecordActions offers={offers}>
                <GridStage width={gridWidth} scale={scale} card={addCard}>
                <ReactGridLayout
                  key={`${add.gridKey}-${sections.redraw}`}
                  layout={narrow ? stacked : sections.drawn}
                  width={gridWidth}
                  // While it can be changed the grid fills the desk, so a card can be dropped below the last widget.
                  className={changing ? "grid-changing min-h-[60vh]" : undefined}
                  positionStrategy={grid.positionStrategy}
                  gridConfig={{ cols: narrow ? 1 : 12, rowHeight: GRID.rowHeight, margin: [GRID.margin, GRID.margin], containerPadding: [GRID.padding, GRID.padding] }}
                  dragConfig={{ enabled: changing && !narrow, handle: ".widget-drag" }}
                  resizeConfig={{ enabled: changing && !narrow }}
                  dropConfig={{ enabled: changing && !narrow, defaultItem: TEMPLATES[DEFAULT_TEMPLATE].size, onDragOver: grid.onDragOver }}
                  onDragStart={add.moveStart}
                  onDragStop={(l, _was, item) => { add.moveEnd(); persist(sections.settle(l, item?.i)); }}
                  onResizeStart={add.moveStart}
                  onResizeStop={(l) => { add.moveEnd(); persist(sections.settle(l)); }}
                  onDrop={(_l, item, e) => { if (item) add.drop(e, { x: item.x, y: item.y }); }}
                >
                  {widgets.filter((w) => !sections.away.has(String(w.id))).map((w) => (
                    <div key={String(w.id)} data-widget={w.id}>
                      {isSection(w) ? (
                        <SectionBar section={w} widgets={sections.standing} data={data} folded={sections.folded.has(String(w.id))} onFold={() => sections.toggle(w.id)} drag={changing && !narrow}
                          action={changing && <SectionMenu section={w} widgets={sections.standing} data={data} canUp={sections.canMove(w.id, -1)} canDown={sections.canMove(w.id, 1)} onMove={(by) => persist(sections.move(w.id, by))} />} />
                      ) : changing || !w.id ? (
                        <WidgetFrame lazy={!sections.printing} widget={w} data={data} targets={targets.filter((d) => d.id !== current.id)} editable={changing} dragHandle={changing} />
                      ) : (
                        // Outside Edit mode a tap on the card opens it large, as Present does one at a time (#826).
                        <OpenLarge className="h-full" title={frameTitle(w, widgetMetrics(w, data), data)} onOpen={() => router.push(largeHref(current.id, w.id!))}>
                          <WidgetFrame lazy={!sections.printing} widget={w} data={data} targets={targets.filter((d) => d.id !== current.id)} editable={false} mayWrite={mayChange} mayCompare={mayCompare} />
                        </OpenLarge>
                      )}
                    </div>
                  ))}
                </ReactGridLayout>
                </GridStage>
                </RecordActions>
                </WaitingContext>
                </RecipeBudgetProvider>
              )}
              <WidgetsJudgementLine widgets={widgets} className="px-4 pb-4" />
            </ThemeScope>
            )}
            </div>
          </>
        )}
      </div>
      {add.panel(data, saved)}
    </div>
  );
}

/** The dashboard's name and introduction, changed in edit mode (spec 0013); the core lets only its owner and Editors. */
function DashboardText({ id, name: savedName, intro: savedIntro }: { id: number; name: string; intro: string }) {
  const router = useRouter();
  const [name, setName] = useState(savedName);
  const [intro, setIntro] = useState(savedIntro);
  const [pending, start] = useTransition();
  const changed = name !== savedName || intro !== savedIntro;
  const save = () => start(async () => {
    try { unwrap(await saveDashboardText(id, { name, intro })); toast.success("Saved"); router.refresh(); } catch (err) { toast.error("Not saved", { description: shown(err) }); }
  });
  return (
    <div className="mt-3 max-w-3xl space-y-2">
      <Input aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
      <Textarea aria-label="Introduction" value={intro} onChange={(e) => setIntro(e.target.value)} maxLength={4000} rows={2} placeholder="An introduction: what this dashboard tells, in a sentence or two. Shown above it, and first in its Read view." />
      {changed && <Button size="sm" disabled={pending || !name.trim()} onClick={save}>Save name and introduction</Button>}
    </div>
  );
}
