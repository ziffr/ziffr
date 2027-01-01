"use client";
// A dashboard's Add widget panel (GLOSSARY: Pool, Widget Template, Preview, Slot, Slide-over; #1338, #3163): the Pool as cards,
// search first. One search field on top, the recent Metrics as chips (a quicker way to set "Show"), then sections that fold, each
// with a count and a header that stays while you scroll: My widgets, Your words, Views, Analyses, Findings, Metrics, then the
// team's templates. Typing opens only the sections with a match and marks it. Which sections are folded is local state, kept nowhere.
// Every style is drawn with the picked Metric, as in the Gallery. On a wide screen it stands beside the dashboard, so cards are
// dragged onto it; on a narrower one it is the Slide-over (a bottom sheet on a phone) and a card is tapped. It draws only what the page holds of the person (series it lacks are fetched
// through the core, for Metrics they see), and adding goes through the caller, to the same placeWidget as before.
import { useMemo, useState, useTransition } from "react";
import { ChevronRight, GripVertical, Info, Plus, Search, Sigma, Rows3, StickyNote, Trash2 } from "lucide-react";
import { tellApart } from "@ziffr/core/metric-names";
import { pickable } from "@ziffr/core/metric-row";
import { PERIOD_LABEL } from "@ziffr/core/periods";
import { sampleCanvasData } from "@ziffr/core/sample-data";
import { sampleDesignWidget } from "@ziffr/core/design-files";
import { widgetMetricIds } from "@ziffr/core/widget-metrics";
import type { CanvasData, Widget, WidgetTemplate } from "@ziffr/core/types";
import { widgetTemplatesByPack } from "@/lib/widget-template-groups";
import { Checkbox } from "@/components/ui/checkbox";
import { numberedOf } from "@ziffr/core/goal-tile";
import { thenNowScaleKey } from "@ziffr/core/goals-then-now-rollup";
import { MANY_RATINGS_MAX } from "@ziffr/core/rating-widget-kinds";
import { deleteSavedWidget, type DropSource } from "@/app/canvas-actions";
import { placedAtOnce } from "@/app/gallery/widget-with";
import { SeriesProvider, useCanvasSeries, useSeriesReady } from "@/canvas/series-store";
import { BesidePanel } from "@/components/beside-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { told } from "@/lib/action-toast";
import { setDrag } from "@/lib/drag";
import { useMedia } from "@/lib/use-media";
import { cn } from "@/lib/utils";
import { designTemplate, TEMPLATES, templateOf } from "@/views/templates";
import { MetricPreview } from "./pool";
import { Preview } from "./preview";
import { OfferedBadge, useOfferedPick } from "./offered-pick";
import { OFFERED_PICK_WORDS } from "@ziffr/core/offered-limits";
import { SlideOverWindow } from "./slide-over-window";
import { WhenVisible } from "./template-browser";
import { TemplateMenu } from "./template-menu";
import { TEMPLATE_GROUPS, builtinTemplates } from "./template-groups";
import { GoalsPicture, type GoalsPictureKind } from "./goals-pictures";
import { WhatChangedPicture } from "./what-changed-picture";
import { StreakPicture } from "./streak-picture";
import { VarianceTablePicture } from "./variance-table-picture";
import { OverdueBoardPicture } from "./overdue-board-picture";
import { Fitted, ViewCard, ViewPicture, useViewsWith } from "./view-cards";
import { PhoneAwareLink } from "@/components/phone-menu";

/** The height of a card's picture where two cards stand side by side. */
const PICTURE = 112;

type Props = {
  data: CanvasData;
  /** The person's saved widgets. */
  saved: Widget[];
  /** The Metric the cards are drawn with, as last picked; without one, the first by name. */
  metricId: number | null;
  onPick: (id: number) => void;
  /** The Dashboard being edited: the core lists the Offered Metrics this person may add to it. */
  dashboardId?: number;
  /** Adds it in the next free place. `startWith` are the Metrics its Slots start from, where it asks for them. */
  onAdd: (source: DropSource, startWith: number[]) => void;
  /** Where cards can be dragged: called as one is picked up, and with null as it is let go. */
  onDrag?: (startWith: number[] | null) => void;
};

/** The panel beside the dashboard (`docked`), else in the Slide-over; there a card is tapped, not dragged. */
export function AddWidget({ docked, onClose, onDrag, ...props }: Props & { docked: boolean; onClose: () => void }) {
  if (!docked) return <SlideOverWindow short title="Add widget" description="Tap a card to add it to the dashboard." onClose={onClose}><Cards {...props} /></SlideOverWindow>;
  return (
    <BesidePanel id="add-widget" title="Add widget" hint="Drag a card onto the dashboard, or press + for the next free place." onClose={onClose}>
      <Cards {...props} onDrag={onDrag} />
    </BesidePanel>
  );
}

/** The panel's content, with a store of its own for the series it draws: the Slide-over is read once and gets no later ones. */
/** A Scale's Steps in words for an offer: every Step for a short Scale, "1 to 10" for a long one. The picker works from the Ratings' own Scales; a key names none. */
function scaleWords(scale: unknown): string {
  const steps = numberedOf(scale);
  return steps.length > 6 ? `${steps[0]!.label} to ${steps.at(-1)!.label}` : steps.map((x) => x.label).join(", ");
}

function Cards(props: Props) {
  const { data, ensure } = useCanvasSeries(props.data);
  return <SeriesProvider ensure={ensure}><Offered {...props} data={data} ensure={ensure} /></SeriesProvider>;
}

/** One Goals widget as a card with a picture (the same kind of card the other widgets have). */
type GoalCard = (r: { id: string; name: string; blurb: string; picture: GoalsPictureKind; source: DropSource; disabled?: boolean }) => React.ReactNode;

/** What each Goals widget that reads many Ratings is called in the picker, and the line under its "all my Ratings" row (spec 0124). */
const MANY_RATINGS_OFFERS = {
  "goals-overview": { title: "Goals overview", blurb: "Every Rating you can see, worst first" },
  "goals-below-target": { title: "Below target", blurb: "Goals short of their Target, worst first" },
  "goals-changes": { title: "Goals: what changed", blurb: "Goals that moved since the last check-in, down first" },
  "goals-check-ins": { title: "Check-in status", blurb: "Who has checked in, who is due, who is late" },
} as const;

/** The cards "all my Ratings" or "the ticked Ratings" for each of the given many-Ratings widgets, in the order given. */
function manyRatingsRows(show: GoalCard, ticked: number[], kinds: (keyof typeof MANY_RATINGS_OFFERS)[], which: "all" | "ticked") {
  return kinds.map((kind) => {
    const { title, blurb } = MANY_RATINGS_OFFERS[kind];
    const all = which === "all";
    const words = all ? "all my Ratings" : "the ticked Ratings";
    return show({
      id: `${kind}-${which}`, name: `${title}, ${words}`, picture: kind, disabled: !all && !ticked.length,
      source: all ? { type: "spec", template: kind, metricIds: [], settings: { ratingSource: "all" } } : { type: "spec", template: kind, metricIds: ticked },
      blurb: all ? `${title}, ${words}. ${blurb}` : `${title}, ${words}. ${ticked.length ? `${ticked.length} ticked` : "Tick Ratings below to choose"}`,
    });
  });
}

/** The cards of a Goals heatmap (spec 0124): one rhythm per grid, so weekly and monthly Goals never share one; "all my Ratings" is offered per rhythm. */
function heatmapRows(show: GoalCard, ticked: number[]) {
  return ([["week", "all my weekly Ratings"], ["month", "all my monthly Ratings"], [null, "the ticked Ratings"]] as const).map(([way, words]) => show({
    id: `goals-heatmap-${way ?? "ticked"}`, name: `Goals heatmap, ${words}`, picture: "goals-heatmap", disabled: !way && !ticked.length,
    source: way ? { type: "spec", template: "goals-heatmap", metricIds: [], settings: { ratingSource: "all", heatmapPeriod: way } } : { type: "spec", template: "goals-heatmap", metricIds: ticked },
    blurb: `Goals heatmap, ${words}. ${way ? `Every Goal by ${way}, the last 8` : ticked.length ? `${ticked.length} ticked, one rhythm` : "Tick Ratings below to choose"}`,
  }));
}

function Offered({ data, ensure, saved, metricId, onPick, onAdd, onDrag, dashboardId }: Props & { ensure: (ids: number[]) => Promise<void> }) {
  const phone = useMedia("(max-width: 639px)");
  const [q, setQ] = useState("");
  /** The Ratings ticked for a Goals overview or Check-in status. */
  const [ticked, setTicked] = useState<number[]>([]);
  const [, start] = useTransition();
  const people = Object.fromEntries(data.people.map((p) => [p.id, p]));
  const firstName = (id: string) => people[id]?.name.split(" ")[0] ?? "someone";
  // Archived Metrics are not offered (GLOSSARY: Archived Metric).
  const choices = useMemo(() => pickable(data.metrics).sort((a, b) => a.name.localeCompare(b.name)), [data.metrics]);
  // Metrics with the same name are told apart by owner, then period and unit.
  const notes = tellApart(choices, firstName);
  const [picked, setPicked] = useState(metricId);
  const metric = choices.find((m) => m.id === picked) ?? choices[0] ?? null;
  const { ready, viewOf } = useViewsWith(data, ensure, metric);
  // What was deleted from here goes at once, also in the Slide-over, which shows what it was opened with.
  const [gone, setGone] = useState<string[]>([]);
  const [about, setAbout] = useState<number | null>(null);
  // The sections that are unfolded: My widgets when there are some, else the Views (a new person would meet a list of folded headers only).
  const [open, setOpen] = useState<Set<string>>(() => new Set([saved.some((w) => w.template !== "canvas") ? "my" : "metric"]));
  // The Metrics the chips offer: those the person's saved widgets draw first, then the first by name; a pick moves to the front.
  const [recent, setRecent] = useState<number[]>(() => {
    const own = saved.flatMap((w) => widgetMetricIds(w.metric_ids, w.settings));
    return [...new Set([...(metricId !== null ? [metricId] : []), ...own, ...choices.map((m) => m.id)])].filter((id) => choices.some((m) => m.id === id)).slice(0, 6);
  });
  const choose = (id: number) => { setPicked(id); onPick(id); setRecent((r) => (r.includes(id) ? r : [id, ...r].slice(0, 6))); };
  // Offered Metrics, as their own rows below the Workspace's: names only, drawn once added (the page holds no numbers of them).
  const offer = useOfferedPick(dashboardId, dashboardId !== undefined);

  /** What the panel offers for a search text ("" is everything): the counts of a folded section come from the same lists. */
  const find = (text: string) => {
    const t = text.trim().toLowerCase();
    const match = (...words: string[]) => words.some((w) => w.toLowerCase().includes(t));
    const templates = data.templates.filter((x): x is WidgetTemplate => x.kind === "widget" && !gone.includes(`t${x.id}`) && match(x.name, x.description));
    return {
      note: match(TEMPLATES.note.label, TEMPLATES.note.blurb, "text", "words"),
      section: match(TEMPLATES.section.label, TEMPLATES.section.blurb, "group", "divider"),
      styles: TEMPLATE_GROUPS.map((g) => ({ ...g, items: builtinTemplates(data.plan).filter((x) => x.kind === g.kind && match(x.label, x.blurb)) })).filter((g) => g.items.length),
      metrics: choices.filter((m) => match(m.name)),
      widgets: saved.filter((w) => !gone.includes(`w${w.id}`) && w.template !== "canvas" && match(w.title ?? "", templateOf(w).label)),
      templates: widgetTemplatesByPack(templates),
      designs: (data.designs ?? []).filter((d) => match(d.name, d.body.description ?? "")),
      // The Goal tile is the one widget of a Rating; only Ratings are offered for it, and only on a plan that has Ratings and Goals (spec 0122).
      goals: data.plan?.goals ? data.metrics.filter((m) => m.kind === "rating" && match(m.name)).sort((a, b) => a.name.localeCompare(b.name)) : [],
      offered: (offer?.groups ?? []).map((g) => ({ source: g.source, rows: g.metrics.filter((m) => match(m.name)) })),
    };
  };
  const query = q.trim();
  const found = find(q);
  const all = find("");
  const { note, section, styles, metrics, widgets, designs, goals } = found;
  // The Scales the person's Ratings use, each one offer for Then and now; a Rating of another Scale is never drawn with them.
  // Only the Ratings "all" would read count (not archived, not hidden from lists), so the offer never names a Scale or a number "all" would not use.
  const countable = all.goals.filter((r) => !r.hidden_from_lists && !r.archived_at);
  const scaleGroups = [...countable.reduce((m, r) => { const k = thenNowScaleKey(r.scale, r.polarity); if (k) m.set(k, { count: (m.get(k)?.count ?? 0) + 1, words: m.get(k)?.words ?? scaleWords(r.scale) }); return m; }, new Map<string, { count: number; words: string }>())]
    .map(([key, g]) => ({ key, ...g }));
  const tickedKeys = new Set(ticked.map((id) => { const r = all.goals.find((x) => x.id === id); return r ? thenNowScaleKey(r.scale, r.polarity) : null; }));
  const tickedKey = ticked.length && tickedKeys.size === 1 ? [...tickedKeys][0] : null;
  const { own, packs } = found.templates;
  const nothing = !!query && !note && !section && !styles.length && !metrics.length && !widgets.length && !own.length && !packs.length && !designs.length && !goals.length && !found.offered.some((g) => g.rows.length);
  // A search opens every section with a match; otherwise the person's own folding rules (kept in this panel only).
  const isOpen = (id: string) => (query ? true : open.has(id));
  const toggle = (id: string) => setOpen((o) => { const n = new Set(o); if (!n.delete(id)) n.add(id); return n; });
  /** A name with the text searched for marked in it. */
  const hl = (text: string) => <Marked text={text} find={query} />;
  /** A folding section: a header that is a button (hidden unless something matches a search), its content only while open. */
  const fold = (id: string, title: string, count: number, total: number, children: React.ReactNode, hint?: string) => (
    <Fold key={id} id={id} title={title} hint={hint} count={query ? `${count} of ${total}` : String(total)} open={isOpen(id)} onToggle={() => toggle(id)}>{children}</Fold>
  );
  const startWith = metric ? [metric.id] : [];
  /** One Widget Template's card, in the team's section and in each Pack's. */
  const templateCard = (t: WidgetTemplate) => card({
    id: `t${t.id}`, name: t.name, source: { type: "template", id: t.id },
    blurb: [t.description, `${t.slots.length} slot${t.slots.length === 1 ? "" : "s"}, by ${t.owner_id === data.viewer ? "you" : firstName(t.owner_id)}.`].filter(Boolean).join(" "),
    picture: () => <ViewPicture template={t} data={data} reflow={phone} maxHeight={PICTURE} />,
    more: <TemplateMenu t={t} mine={t.owner_id === data.viewer} people={data.people} shown onDeleted={() => setGone((g) => [...g, `t${t.id}`])} />,
  });

  /** What makes something draggable where it can be dragged. */
  const drag = (source: DropSource) => (onDrag ? {
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      setDrag(source);
      e.dataTransfer.setData("text/plain", JSON.stringify(source));
      e.dataTransfer.effectAllowed = "copy" as const;
      onDrag(startWith);
    },
    onDragEnd: () => { setDrag(null); onDrag(null); },
  } : {});

  const card = ({ id, name, blurb, why, source, picture, more, disabled }: { disabled?: boolean; id: string; name: string; blurb?: string; why?: string | null; source: DropSource; picture: () => React.ReactNode; more?: React.ReactNode }) => {
    const add = () => { if (!disabled) onAdd(source, startWith); };
    return (
      <ViewCard
        key={id}
        aria-disabled={disabled || undefined}
        compact
        name={hl(name)}
        blurb={blurb}
        why={why}
        title={blurb}
        data-card={id}
        {...(disabled ? {} : drag(source))}
        // Dragged beside the dashboard; elsewhere the whole card is the way to add it.
        onClick={onDrag || disabled ? undefined : add}
        className={disabled ? "cursor-not-allowed opacity-60" : onDrag ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"}
        picture={<WhenVisible className="flex min-w-0 items-center justify-center overflow-hidden max-sm:min-h-32 sm:h-28">{picture}</WhenVisible>}
        action={
          <span className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
            {more}
            <Button variant="outline" size="icon-sm" className="max-lg:size-11" title="Add" aria-label={`Add ${name}`} disabled={disabled} onClick={add}><Plus aria-hidden /></Button>
          </span>
        }
      />
    );
  };

  /** A Goals widget's card: the same card as any widget, with a sketch of it drawn with made-up Goals. */
  const show: GoalCard = ({ id, name, blurb, picture, source, disabled }) => card({ id, name, blurb, source, disabled, picture: () => <GoalsPicture kind={picture} /> });

  /** A line of the list: dragged or tapped like a card, with + for the next free place. */
  const row = ({ name, source, onPointerEnter, children, more, disabled }: { name: string; source: DropSource; onPointerEnter?: () => void; disabled?: boolean; children: React.ReactNode; more?: React.ReactNode }) => {
    const add = () => onAdd(source, startWith);
    return (
      <div {...(disabled ? {} : drag(source))} aria-disabled={disabled || undefined} onPointerEnter={onPointerEnter} onClick={onDrag || disabled ? undefined : add} className={cn(disabled && "opacity-60", "flex min-h-11 items-center gap-2 rounded-[var(--radius-control)] px-2 text-sm hover:bg-[var(--card)]", disabled ? "cursor-not-allowed" : onDrag ? "cursor-grab active:cursor-grabbing" : "cursor-pointer")}>
        {onDrag && <GripVertical aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
        <span className="min-w-0 flex-1 py-1">{children}</span>
        <span className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {more}
          <Button variant="outline" size="icon-sm" className="max-lg:size-11" title="Add" aria-label={`Add ${name}`} disabled={disabled} onClick={add}><Plus aria-hidden /></Button>
        </span>
      </div>
    );
  };

  const styleCards = (g: (typeof styles)[number]) => fold(g.kind, g.title, g.items.length, all.styles.find((x) => x.kind === g.kind)?.items.length ?? g.items.length, (
      <ul className={CARDS}>
        {g.items.map((t) => {
          const view = viewOf(t.id);
          return card({
            id: `b${t.id}`, name: t.label, blurb: t.blurb, why: view.why,
            // Only what the view needs is asked: with one Metric picked, a style for one Metric asks nothing.
            source: { type: "spec", template: t.id, metricIds: placedAtOnce(t.id, metric, view) },
            picture: () => <ViewPicture template={t.id} view={view} drawing={!!metric && !ready} data={data} reflow={phone} maxHeight={PICTURE} />,
          });
        })}
      </ul>
  ));

  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search widgets and Metrics" aria-label="Search what you can add" autoComplete="off" className="pl-8 max-lg:h-11" />
        </div>
        {recent.length > 0 && (
          // One row that scrolls on its own: the page and the panel never scroll sideways.
          <div role="group" aria-label="Show with a recent Metric" className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1">
            {recent.map((id) => {
              const m = choices.find((c) => c.id === id)!;
              const label = `${m.name}${notes.has(m.id) ? ` (${notes.get(m.id)})` : ""}`;
              return (
                <Button key={id} type="button" variant={metric?.id === id ? "default" : "outline"} size="sm" aria-pressed={metric?.id === id} title={label} className="max-w-48 shrink-0 rounded-full max-lg:h-11" onClick={() => choose(id)}>
                  <span className="truncate">{label}</span>
                </Button>
              );
            })}
          </div>
        )}
        {choices.length > 0 ? (
          <label className="flex items-center gap-2 text-sm">
            <span className="shrink-0 font-medium">Show:</span>
            <NativeSelect className="w-full min-w-0 [&>select]:max-lg:h-11" value={metric?.id ?? ""} onChange={(e) => choose(Number(e.target.value))}>
              {choices.map((m) => <NativeSelectOption key={m.id} value={m.id}>{m.name}{notes.has(m.id) ? ` (${notes.get(m.id)})` : ""}</NativeSelectOption>)}
            </NativeSelect>
          </label>
        ) : (
          <p className="text-sm text-muted-foreground">No metrics yet. <PhoneAwareLink plain href="/metrics/new" className="underline">Describe your first one</PhoneAwareLink>; metrics teammates share with you show up here too.</p>
        )}
      </div>
      <p role="status" className="text-sm text-muted-foreground empty:hidden">{nothing ? "Nothing matches." : ""}</p>
      {(widgets.length > 0 || !query) && fold("my", "My widgets", widgets.length, all.widgets.length, (
        <ul className={CARDS}>
          {widgets.map((w) => card({
            id: `w${w.id}`, name: w.title ?? templateOf(w).label, blurb: templateOf(w).label, source: { type: "widget", id: w.id },
            // A saved widget is the person's own: its card draws their data, never more than placing it would show.
            picture: () => <SavedPicture widget={w} data={data} reflow={phone} />,
            more: <Button variant="ghost" size="icon-sm" className="max-lg:size-11" title="Delete saved widget" aria-label={`Delete ${w.title}`} onClick={() => start(async () => { if (!told(await deleteSavedWidget(w.id))) setGone((g) => [...g, `w${w.id}`]); })}><Trash2 aria-hidden /></Button>,
          }))}
        </ul>
      ), widgets.length ? undefined : "Open any widget’s ⋯ menu, then “Save as…”, “Widget”.")}
      {(note || section) && fold("note", "Your words", Number(note) + Number(section), 2, (
        <>
        {note && <div data-card="note">
          {row({
            name: TEMPLATES.note.label,
            source: { type: "spec", template: "note", metricIds: [] },
            children: <><span className="flex items-center gap-1.5"><StickyNote aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />{hl(TEMPLATES.note.label)}</span><span className="block text-xs text-muted-foreground">{TEMPLATES.note.blurb}</span></>,
          })}
        </div>}
        {section && <div data-card="section">
          {row({
            name: TEMPLATES.section.label,
            source: { type: "spec", template: "section", metricIds: [] },
            children: <><span className="flex items-center gap-1.5"><Rows3 aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />{hl(TEMPLATES.section.label)}</span><span className="block text-xs text-muted-foreground">{TEMPLATES.section.blurb}</span></>,
          })}
        </div>}
        </>
      ))}
      {styles.map(styleCards)}
      {metrics.length > 0 && fold("metrics", "Metrics", metrics.length, all.metrics.length, (
        <ul className="space-y-0.5">
          {metrics.map((m) => (
            <li key={m.id}>
              {/* Pointing at it starts fetching its series, so it is usually there by the time it is dropped (ticket #125). */}
              {row({
                name: m.name,
                source: { type: "metric", id: m.id },
                onPointerEnter: () => void ensure([m.id]),
                more: <Button variant="ghost" size="icon-sm" className="max-lg:size-11" title="About it" aria-label={`About ${m.name}`} aria-expanded={about === m.id} onClick={() => { void ensure([m.id]); setAbout(about === m.id ? null : m.id); }}><Info aria-hidden /></Button>,
                children: <>
                  <span className="flex items-center gap-1.5"><span className="break-words">{hl(m.name)}</span>{m.formula && <Sigma aria-label="derived" className="size-3.5 shrink-0 text-muted-foreground" />}</span>
                  <span className="block text-xs text-muted-foreground">{notes.get(m.id) ?? [PERIOD_LABEL[m.period], m.owner_id !== data.viewer && firstName(m.owner_id)].filter(Boolean).join(", ")}</span>
                </>,
              })}
              {about === m.id && <div className="stock mx-2 mb-2 rounded-[var(--radius-card)] p-3"><MetricPreview metric={m} data={data} /></div>}
            </li>
          ))}
          {(!query || "streak in a row on target run".includes(query.toLowerCase())) && (
            // Streak (spec 0126): chosen Metrics with a Target; the Slot asks which, never "all I may see".
            <li>
              <ul className={CARDS}>
                {card({ id: "streak", name: TEMPLATES.streak.label, blurb: TEMPLATES.streak.blurb, source: { type: "spec", template: "streak", metricIds: [] }, picture: () => <StreakPicture /> })}
              </ul>
            </li>
          )}
          {(!query || "variance table actual target against budget".includes(query.toLowerCase())) && (
            // Variance table (spec 0126): chosen Metrics; the Slot asks which, never "all I may see".
            <li>
              <ul className={CARDS}>
                {card({ id: "variance-table", name: TEMPLATES["variance-table"].label, blurb: TEMPLATES["variance-table"].blurb, source: { type: "spec", template: "variance-table", metricIds: [] }, picture: () => <VarianceTablePicture /> })}
              </ul>
            </li>
          )}
          {(!query || "what changed moved history unusual".includes(query.toLowerCase())) && (
            // The Metrics that moved most against their own history (spec 0126), beside the Metrics they rank.
            <li>
              <ul className={CARDS}>
                {([["week", "this week"], ["month", "this month"]] as const).map(([way, words]) => card({
                  id: `what-changed-${way}`, name: `What changed ${words}`,
                  blurb: `What changed ${words}, all my Metrics. ${TEMPLATES["what-changed"].blurb}`,
                  source: { type: "spec", template: "what-changed", metricIds: [], settings: { metricSource: "all", changeWindow: way } },
                  picture: () => <WhatChangedPicture />,
                }))}
              </ul>
            </li>
          )}
          {(!query || "overdue board late due reminder ask again workflow".includes(query.toLowerCase())) && (
            // The Overdue board (spec 0126): late and due-soon values of my Metrics with a Workflow; never in a View Link.
            <li>
              <ul className={CARDS}>
                {card({ id: "overdue-board", name: TEMPLATES["overdue-board"].label, blurb: `All my Metrics. ${TEMPLATES["overdue-board"].blurb}`, source: { type: "spec", template: "overdue-board", metricIds: [], settings: { metricSource: "all" } }, picture: () => <OverdueBoardPicture /> })}
              </ul>
            </li>
          )}
        </ul>
      ), "On its own, as a plain Number, or Number + sparkline once it has two values.")}
      {goals.length > 0 && fold("goals", "Goals", goals.length, all.goals.length, (
        <div className="space-y-3">
          <ul className={CARDS}>
            {manyRatingsRows(show, ticked, ["goals-overview"], "all")}
            {manyRatingsRows(show, ticked, ["goals-overview"], "ticked")}
            {/* Then and now (spec 0124): Ratings that share ONE Scale, so each Scale the person's Ratings use is its own offer; the ticked Ratings are offered when they all share one. */}
            {scaleGroups.map((g) => show({
              id: `then-now-${g.key}`, name: `Then and now, all Ratings on ${g.words}`, picture: "goals-then-now",
              source: { type: "spec", template: "goals-then-now", metricIds: [], settings: { ratingSource: "all", thenNowScale: g.key } },
              blurb: `Then and now, all Ratings on ${g.words}. ${g.count} ${g.count === 1 ? "Rating" : "Ratings"}, start of quarter to now`,
            }))}
            {tickedKey && show({
              id: "then-now-ticked", name: "Then and now, the ticked Ratings", picture: "goals-then-now",
              source: { type: "spec", template: "goals-then-now", metricIds: ticked, settings: { thenNowScale: tickedKey } },
              blurb: `Then and now, the ticked Ratings. ${ticked.length} ticked, all on one Scale`,
            })}
            {manyRatingsRows(show, ticked, ["goals-below-target", "goals-changes", "goals-check-ins"], "all")}
            {manyRatingsRows(show, ticked, ["goals-below-target", "goals-changes", "goals-check-ins"], "ticked")}
            {heatmapRows(show, ticked)}
          </ul>
          <ul className="space-y-0.5">
            {goals.map((m) => (
              <li key={m.id} className="flex items-center gap-1">
                <label className="flex size-11 shrink-0 cursor-pointer items-center justify-center" title={`Tick ${m.name} for a Goals overview, Check-in status or heatmap`}>
                  <Checkbox aria-label={`Tick ${m.name} for a Goals overview, Check-in status or heatmap`} checked={ticked.includes(m.id)} disabled={!ticked.includes(m.id) && ticked.length >= MANY_RATINGS_MAX}
                    onCheckedChange={() => setTicked((t) => (t.includes(m.id) ? t.filter((x) => x !== m.id) : [...t, m.id]))} />
                </label>
                <div className="min-w-0 flex-1">
                  {row({
                    name: m.name,
                    source: { type: "spec", template: "goal", metricIds: [m.id] },
                    children: <><span className="break-words">{hl(m.name)}</span><span className="block text-xs text-muted-foreground">Goal tile</span></>,
                  })}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {!data.plan?.goals && !query && (
        <p className="px-2 text-xs text-muted-foreground" data-testid="goals-plan-note">Ratings and Goals are part of a paid plan. <PhoneAwareLink plain href="/settings/plan" className="underline">See plans</PhoneAwareLink></p>
      )}
      {offer && found.offered.map((g, i) => {
        if (!g.rows.length) return null;
        const full = offer.used >= offer.limit;
        return fold(`from-${g.source}`, `From ${g.source}`, g.rows.length, all.offered[i]?.rows.length ?? g.rows.length, (
          <>
            <ul className="space-y-0.5">
              {g.rows.map((m) => (
                <li key={m.id}>
                  {row({
                    name: m.name,
                    source: { type: "metric", id: m.id },
                    disabled: full,
                    children: <>
                      <span className="flex items-center gap-1.5"><span className="break-words">{hl(m.name)}</span><OfferedBadge /></span>
                      <span className="block text-xs text-muted-foreground">{PERIOD_LABEL[m.period]}{m.unit ? `, ${m.unit}` : ""}</span>
                    </>,
                  })}
                </li>
              ))}
            </ul>
            {full && <p role="status" className="px-2 pt-1 text-xs text-muted-foreground">{OFFERED_PICK_WORDS.dashboardFull}</p>}
          </>
        ), "Offered to this Workspace. On its own, as a plain Number, or Number + sparkline once it has two values.");
      })}
      {(own.length > 0 || !query) && fold("team", "The team’s templates", own.length, all.templates.own.length, (
        <ul className={CARDS}>{own.map(templateCard)}</ul>
      ), own.length ? undefined : "Open any widget’s ⋯ menu, then “Save as…”, “Template”.")}
      {packs.map((p) => fold(`pack-${p.pack}`, p.title, p.items.length, all.templates.packs.find((x) => x.pack === p.pack)?.items.length ?? p.items.length, (
        <ul className={CARDS}>{p.items.map(templateCard)}</ul>
      )))}
      {designs.length > 0 && fold("designs", "The Workspace’s View Designs", designs.length, all.designs.length, (
        <ul className={CARDS}>
          {designs.map((d) => card({
            id: `d${d.id}`, name: d.name, blurb: d.body.description,
            // Placed with the design as the Workspace keeps it; the core looks it up again by its id.
            source: { type: "spec", template: "design", metricIds: [], settings: { ...designTemplate(d.body).settings, design: { id: d.id, body: d.body } } },
            picture: () => <DesignPicture design={d} data={data} reflow={phone} />,
          }))}
        </ul>
      ), "A View Design is your own way of drawing a Metric, written as a file.")}
    </div>
  );
}

/** Two cards to a row; one on a phone, where a picture scaled to half the screen cannot be read. */
const CARDS = "grid grid-cols-1 gap-3 sm:grid-cols-2";

/** A section that folds: its header is a button (a disclosure) that stays at the top while the list scrolls; the count says how much is inside. */
function Fold({ id, title, hint, count, open, onToggle, children }: { id: string; title: string; hint?: string; count: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2">
      <h3 className="sticky top-0 z-10 text-sm font-semibold tracking-normal">
        <Button type="button" variant="outline" aria-expanded={open} aria-controls={`add-widget-${id}`} onClick={onToggle} className="h-auto min-h-11 w-full justify-start gap-2 bg-card px-3 dark:bg-card dark:hover:bg-muted text-left text-sm font-semibold">
          <ChevronRight aria-hidden className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
          <span className="min-w-0 flex-1 truncate">{title}</span>
          <span className="shrink-0 text-xs font-normal text-muted-foreground">{count}</span>
        </Button>
      </h3>
      {open && (
        <div id={`add-widget-${id}`} className="space-y-2">
          {hint && <p className="px-1 text-xs text-muted-foreground">{hint}</p>}
          {children}
        </div>
      )}
    </section>
  );
}

/** A name with the first place the search text occurs marked; plain when nothing is searched. */
function Marked({ text, find }: { text: string; find: string }) {
  const at = find ? text.toLowerCase().indexOf(find.toLowerCase()) : -1;
  if (at < 0) return <>{text}</>;
  return <>{text.slice(0, at)}<mark className="rounded-sm bg-chart-3/35 text-inherit">{text.slice(at, at + find.length)}</mark>{text.slice(at + find.length)}</>;
}

/** A saved widget drawn from the person's data; its series are asked for once its card is in view. */
function SavedPicture({ widget, data, reflow }: { widget: Widget; data: CanvasData; reflow: boolean }) {
  const ready = useSeriesReady(widgetMetricIds(widget.metric_ids, widget.settings), data);
  if (!ready) return <p className="py-10 text-sm text-muted-foreground">Drawing…</p>;
  return <Fitted>{(width) => <Preview widget={widget} data={data} size={{ w: widget.w, h: widget.h }} width={width} maxHeight={PICTURE} reflow={reflow} />}</Fitted>;
}

/** A View Design of the Workspace drawn with Sample Data. */
function DesignPicture({ design, data, reflow }: { design: NonNullable<CanvasData["designs"]>[number]; data: CanvasData; reflow: boolean }) {
  const sample = useMemo(() => sampleCanvasData(data.viewer, data.numberStyle), [data.viewer, data.numberStyle]);
  return <Fitted>{(width) => <Preview widget={sampleDesignWidget(design.body)} data={sample} size={design.body.size} width={width} maxHeight={PICTURE} reflow={reflow} sample />}</Fitted>;
}
