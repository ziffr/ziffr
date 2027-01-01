"use client";
import { missingQuestion } from "@ziffr/core/analyses-design";
import { ActionThreadRow } from "@/components/action-thread-row";
import { VARIANCE_COLUMNS } from "@ziffr/core/variance-table";
import { approvalQuestionForWeb } from "@ziffr/core/approval-question";
import { RelativeTime } from "@/components/relative-time";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { told } from "@/lib/action-toast";
import { format } from "date-fns";
import { Archive, Tags, CalendarRange, Check, GitBranch, Lightbulb, LayoutTemplate, PencilLine, Scale, ExternalLink, GripVertical, History, ListChecks, ListTodo, MessageCircleQuestion, Maximize2, MoreHorizontal, Palette, PanelRightOpen, Trash2 } from "lucide-react";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuSub, ContextMenuSubContent, ContextMenuSubTrigger, ContextMenuTrigger, ContextMenuCheckboxItem, ContextMenuRadioGroup, ContextMenuRadioItem } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger, DropdownMenuCheckboxItem, DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Field, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useConfirm } from "@/components/confirm-dialog";
import { TakeawayHostProvider, type TakeawayHost } from "@/views/takeaway-host";
import { WidgetBody, widgetMetrics } from "@/views/widget-body";
import { LazyMetricChart } from "./lazy-metric-chart";
import { templatesFor, TEMPLATES, templateOf } from "@/views/templates";
import { StoryEditor } from "@/components/story-editor";
import { isCalmNumber } from "@/views/calm-number";
import { CompareStrip, DEFAULT_COMPARE } from "@/components/compare-strip";
import { CompareTable } from "@/components/compare-table";
import { ComparisonsMenu } from "@/components/comparisons-menu";
import { openQuickLook } from "@/components/metric-quick-look";
import { OpenActionsButton } from "@/components/metric-actions-panel";
import { VersionsPanel } from "@/components/versions-panel";
import { judgedAgainst, resolverFrom } from "@ziffr/core/compare";
import { placeWidgetAsking } from "@/lib/place-consenting";
import { applyTemplate, assignInPlace, getHistory, peopleWhoSee, removeWidget, saveToPool, updateWidget, type DropSource } from "@/app/canvas-actions";
import { formatValue, health, SOURCE_LABEL } from "@ziffr/core/format";
import type { Action, ActionKind, CanvasData, Observation, TemplateId, Widget, WidgetSettings, WidgetTemplate } from "@ziffr/core/types";
import { cn } from "@/lib/utils";
import { isArchived } from "@ziffr/core/metric-row";
import { isSection } from "@ziffr/core/section-rules";
import { widgetMetricIds } from "@ziffr/core/widget-metrics";
import { widgetList } from "@ziffr/core/widget-list";
import { SlideOverWindow } from "./slide-over-window";
import { WidgetMetricsPanel } from "./widget-metrics-panel";
import { SaveTemplateDialog } from "@/components/save-template-dialog";
import { WidgetKeepMenu, type KeepMenuKit } from "@/components/widget-keep-menu";
import { AddToDeckDialog } from "@/components/add-to-deck-dialog";
import { CHOOSABLE_CONNECTOR_IDS, CONNECTORS, CONNECTOR_IDS, type ConnectorId } from "@ziffr/core/connectors/index";
import { useSlotFill } from "@/components/slot-dialog";
import { WidgetTitleEditor } from "./widget-title-editor";
import { FullScreenDialog } from "./full-screen";
import { ReadOnlyFrame, SectionAlone, frameTitle, NOTE_HEADING, type FrameWidget } from "./read-only-frame";
import { NoteEditor, NoteStart } from "./note-editor";
import { noteCardClass, noteTextOf } from "@/views/note-view";
import { WidgetScaleProvider, widgetScaleStyle, useMeasuredWidgetScale } from "@/views/widget-scale";
import { HEADER_FITS, HeaderStatusProvider, type HeaderStatus } from "@/views/header-status";
import { TargetChip } from "@/components/target-chip";
import { ObservationDetailsProvider, cachedLoader } from "@/views/observation-tip";
import { observationDetailsAction } from "@/app/observation-actions";
import { HistoryNotes } from "@/components/history-notes";
import type { ShownNote } from "@ziffr/core/value-notes";
import { designOf, duplicateAsDesign } from "@ziffr/core/design-files";
import { downloadDesign } from "@/lib/design-download";
import { Preview, TemplatePreview } from "./preview";
import { periodLabel } from "@ziffr/core/periods";
import type { SlopeChoice } from "@ziffr/core/slope-chart";
import { takesTagSource, withoutTagSource } from "@ziffr/core/widget-templates";
import { combines, DISPLAY_LABEL, displayPeriodsFor, NOT_COMBINED, SHOWN_BY, type DisplayPeriod } from "@ziffr/core/display-periods";


type Props = {
  widget: FrameWidget;
  data: CanvasData;
  /** Dashboards the viewer may add widgets to (for "Add to dashboard"). */
  targets: { id: number; name: string }[];
  /** Widget lives on a dashboard the viewer may edit: restyle and remove persist. */
  editable?: boolean;
  /** Analysis results: restyling isn't offered. */
  className?: string;
  dragHandle?: boolean;
  /** The viewer may change this dashboard but is not editing it: an empty Note Widget still offers to be written. */
  mayWrite?: boolean;
  /** Draw the chart only when the widget is near the screen (a dashboard): its frame and a same-sized skeleton show at once. */
  lazy?: boolean;
  /** Outside Edit mode, someone who may change this dashboard still chooses a Widget's Comparisons. The core checks the change. */
  mayCompare?: boolean;
  /** View Links: the card and its numbers only, no menus and nothing that calls the server. */
  readOnly?: boolean;
  /** No Maximise in the menu: the card is already presented full size (Present mode). */
  noMaximise?: boolean;
};

type Panel = "history" | "ask" | "story" | "title" | "versions" | "save" | null;

/** What a slope chart can compare, as the Compare menu words it. */
const SLOPE_WAYS: [SlopeChoice, string][] = [["auto", "What I placed"], ["previous", "Rows against the period before"], ["year", "Rows against a year earlier"], ["metrics", "Several Metrics"]];

export function WidgetFrame(props: Props) {
  if (props.readOnly) return <ReadOnlyFrame widget={props.widget} data={props.data} className={props.className} maximise={!props.noMaximise} />;
  // A page draws a Section with the cards around it (section-bar.tsx); on its own it has no card to act on.
  if (isSection(props.widget)) return <SectionAlone widget={props.widget} data={props.data} className={props.className} />;
  return <InteractiveFrame {...props} />;
}

/** The window What changed looks at (spec 0126): a setting of the widget, nothing is kept about when anyone last looked. */
function ChangeWindowMenu({ K, widget, change }: { K: typeof CM | typeof DM; widget: Props["widget"]; change: (patch: Parameters<typeof updateWidget>[1]) => void }) {
  return (
    <K.Sub>
      <K.SubTrigger className="min-h-11"><Scale /> Look at</K.SubTrigger>
      <K.SubContent>
        {([["week", "This week"], ["month", "This month"]] as const).map(([way, label]) => (
          <K.Item key={way} className="min-h-11" onClick={() => change({ settings: { ...widget.settings, changeWindow: way } })}>
            <Check aria-hidden className={(widget.settings.changeWindow ?? "week") === way ? "" : "invisible"} /> {label}
          </K.Item>
        ))}
      </K.SubContent>
    </K.Sub>
  );
}

/** The look of a Number widget. "With trend" is the default and is stored as no setting at all. */
function NumberLookMenu({ K, widget, change, setLook }: { K: typeof CM | typeof DM; widget: Props["widget"]; change: (patch: Parameters<typeof updateWidget>[1]) => void; setLook: (v: null) => void }) {
  const { numberLook, ...rest } = widget.settings;
  return (
    <>
      <K.Separator />
      {/* Plain items, as for Show notes: a radio group does not fire inside this nested submenu. */}
      {([["With trend", undefined], ["Calm", "calm"]] as const).map(([text, look]) => (
        <K.Item key={text} onPointerEnter={() => setLook(null)} onClick={() => change({ settings: look ? { ...rest, numberLook: look } : rest })} aria-current={numberLook === look ? "true" : undefined}>
          <Check aria-hidden className={numberLook === look ? "" : "invisible"} /> Look: {text}
        </K.Item>
      ))}
    </>
  );
}

/** The period and columns of a Variance table (spec 0126): settings of the widget, so a Deck or Snapshot shows the same table. */
function VarianceMenu({ K, widget, change }: { K: typeof CM | typeof DM; widget: Props["widget"]; change: (patch: Parameters<typeof updateWidget>[1]) => void }) {
  const back = widget.settings.varianceBack ?? 0;
  const cols = widget.settings.varianceColumns ?? [...VARIANCE_COLUMNS];
  const LABEL = { target: "Target", variance: "Variance", previous: "Period before" } as const;
  return (
    <>
      <K.Sub>
        <K.SubTrigger className="min-h-11"><CalendarRange /> Period</K.SubTrigger>
        <K.SubContent>
          {Array.from({ length: 6 }, (_, n) => (
            <K.Item key={n} className="min-h-11" onClick={() => change({ settings: { ...widget.settings, varianceBack: n } })}>
              <Check aria-hidden className={back === n ? "" : "invisible"} /> {n === 0 ? "Latest finished period" : n === 1 ? "The one before" : `${n} periods before`}
            </K.Item>
          ))}
        </K.SubContent>
      </K.Sub>
      <K.Sub>
        <K.SubTrigger className="min-h-11"><Scale /> Columns</K.SubTrigger>
        <K.SubContent>
          {VARIANCE_COLUMNS.map((c) => (
            <K.Item key={c} className="min-h-11" onClick={() => change({ settings: { ...widget.settings, varianceColumns: cols.includes(c) ? cols.filter((x) => x !== c) : VARIANCE_COLUMNS.filter((x) => x === c || cols.includes(x)) } })}>
              <Check aria-hidden className={cols.includes(c) ? "" : "invisible"} /> {LABEL[c]}
            </K.Item>
          ))}
        </K.SubContent>
      </K.Sub>
    </>
  );
}

/** A widget seen through a View Link (GLOSSARY: View Link): what it shows, nothing it can do. */
function InteractiveFrame({ widget, data, targets, editable = false, className, dragHandle, mayWrite = false, mayCompare = false, lazy, noMaximise = false }: Props) {
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [deckOpen, setDeckOpen] = useState(false);
  const [maximised, setMaximised] = useState(false);
  const [metricsOpen, setMetricsOpen] = useState(false);
  const slotFill = useSlotFill(data);
  const { confirm, dialog: confirmDialog } = useConfirm();
  const router = useRouter();
  const frame = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  // Its words, rows and axes grow with the card, from a usual Widget up to presenting size (#763).
  const scale = useMeasuredWidgetScale(frame);
  // A point's popup asks the core for its Source, submitter and open Threads (#789), as the signed-in person; a widget of
  // a Snapshot's deck (asOf) shows only what its data carries, like a View Link (read-only cards provide no loader).
  const details = useMemo(() => (widget.settings.asOf ? null : cachedLoader(observationDetailsAction)), [widget.settings.asOf]);
  const [panel, setPanel] = useState<Panel>(null);
  // The target chip the body would draw, shown beside the title instead (views/header-status.tsx).
  const [status, setStatus] = useState<HeaderStatus | null>(null);
  // The Takeaway words of an analysis open from the menu, not under the chart; the entry is there when the View has any.
  const [hasTakeaway, setHasTakeaway] = useState(false);
  const [takeawayOpen, setTakeawayOpen] = useState(false);
  const takeawayHost = useMemo<TakeawayHost>(() => ({ mode: "panel", open: takeawayOpen, setOpen: setTakeawayOpen, setHas: setHasTakeaway }), [takeawayOpen]);
  const [period, setPeriod] = useState<string | null>(null);
  const [kind, setKind] = useState<ActionKind>("question");
  const [pending, start] = useTransition();
  const ms = widgetMetrics(widget, data);
  const m = ms[0];
  const offeredPages = widgetMetricIds(widget.metric_ids, widget.settings).flatMap((id) => { const t = data.offered?.[id]; return t?.state === "available" && t.page ? [{ id, name: t.metric.name }] : []; });
  // A Note Widget is words, written in its own card.
  const isNote = widget.template === "note";
  const [writing, setWriting] = useState(false);
  const mayWriteNote = isNote && !!widget.id && (editable || mayWrite);
  const unwritten = isNote && !noteTextOf(widget.settings);
  const saveNote = (note: Parameters<typeof updateWidget>[1]) => start(async () => { if (told(await updateWidget(widget.id!, note), "Not saved")) return; setWriting(false); });
  const isMetricWidget = templateOf(widget).kind !== "analysis" && !isNote;
  const isStory = templateOf(widget).kind === "story";
  const hasBreakdown = !!m && Object.keys(data.breakdowns[m.id] ?? {}).length > 0;
  const [row, setRow] = useState<string | null>(null);
  // A story carries its own headline, so its frame header stays quiet.
  const isLayout = templateOf(widget).kind === "layout";
  // A Free Layout is only kept: nothing in its menu changes it or makes another.
  // The View Design the widget is drawn with, to take away as a file: none for a Finding or a Free layout.
  const ownDesign = designOf(widget);
  const title = frameTitle(widget, ms, data);
  // What the card is called where it has no title of its own: in the names of its menu and buttons.
  const called = title || templateOf(widget).label;
  const open = ms.reduce((n, x) => n + (data.openActions[x.id] ?? 0), 0);
  const notes = ms.reduce((n, x) => n + (data.openNotes?.[x.id] ?? 0), 0);
  const source: DropSource = widget.id ? { type: "widget", id: widget.id } : { type: "spec", template: widget.template, metricIds: widget.metric_ids, settings: widget.settings, title: widget.title ?? undefined };

  const openPanel = (p: Panel, k?: ActionKind) => {
    if (k) setKind(k);
    // Let the menu close first. The Slide-over returns focus to what has it on opening, so focus the menu's button, not the entry that is gone.
    setTimeout(() => {
      menuButton.current?.focus({ preventScroll: true });
      setPanel(p);
    }, 0);
  };
  const widgetTemplates = data.templates.filter((t): t is WidgetTemplate => t.kind === "widget");
  const applyTeamTemplate = async (t: WidgetTemplate) => {
    if (!widget.id) return;
    const fills = await slotFill.ask(t, ms.map((x) => x.id));
    if (!fills) return;
    start(async () => {
      try {
        unwrap(await applyTemplate(widget.id!, t.id, fills));
      } catch (err) {
        toast.error("Template not applied", { description: shown(err) });
      }
    });
  };
  // The option under the pointer or focus in Change view, drawn beside the menu (spec 0011).
  const [look, setLook] = useState<{ kind: "builtin"; id: TemplateId } | { kind: "team"; t: WidgetTemplate } | null>(null);
  // A change the core refuses says why; nothing else on the widget would.
  const change = (patch: Parameters<typeof updateWidget>[1]) => start(async () => { told(await updateWidget(widget.id!, patch), "Not changed"); });
  const restyle = (template: TemplateId) => widget.id && change({ template });
  const setDisplay = (display: DisplayPeriod | undefined) => {
    if (!widget.id) return;
    const { display: _old, ...rest } = widget.settings;
    void _old;
    change({ settings: display ? { ...rest, display } : rest });
  };
  const toggle = (key: keyof WidgetSettings) => widget.id && change({ settings: { ...widget.settings, [key]: !widget.settings[key] } });
  // "On hover" is the default and is stored as no setting at all.
  const showNotes = (mode: WidgetSettings["showNotes"]) => {
    if (!widget.id) return;
    const settings = { ...widget.settings };
    delete settings.showNotes;
    change({ settings: mode ? { ...settings, showNotes: mode } : settings });
  };
  // The list becomes fixed only on a yes: the Metrics shown now are then shown to everyone the dashboard is shared with.
  const stopFollowingTag = async () => {
    if (!(await confirm({ title: "Keep today's Metrics and stop following the Tag?", description: "These Metrics will be shown to everyone this dashboard is shared with.", confirmLabel: "Stop following the Tag", destructive: false }))) return;
    change({ settings: withoutTagSource(widget.settings), metricIds: widget.metric_ids });
  };

  // One item list, rendered both as right-click menu and ⋯ menu.
  const items = (K: typeof CM | typeof DM) => (
    <>
      {!noMaximise && <K.Item onClick={() => setTimeout(() => setMaximised(true), 0)}><Maximize2 /> Maximise</K.Item>}
      {m && <K.Item onClick={() => openPanel("history")}><History /> History</K.Item>}
      {m && <K.Item onClick={() => openPanel("ask", "question")}><MessageCircleQuestion /> Ask a question…</K.Item>}
      {m && <K.Item onClick={() => openPanel("ask", "task")}><ListTodo /> Assign a task…</K.Item>}
      <K.Separator />
      {isMetricWidget && !isLayout && editable && (
        <K.Sub>
          <K.SubTrigger><Palette /> Change view</K.SubTrigger>
          <K.SubContent className="flex items-stretch p-0" onPointerLeave={() => setLook(null)}>
            <div className="min-w-52 p-1">
              {/* Plain items: Base UI's radio group did not fire inside this nested context submenu. */}
              {templatesFor(hasBreakdown).map((t) => (
                <K.Item key={t.id} onClick={() => restyle(t.id)} onPointerEnter={() => setLook({ kind: "builtin", id: t.id })} onFocus={() => setLook({ kind: "builtin", id: t.id })} aria-current={widget.template === t.id ? "true" : undefined}>
                  <Check aria-hidden className={widget.template === t.id ? "" : "invisible"} /> {t.label}
                </K.Item>
              ))}
              {widget.id && widgetTemplates.length > 0 && (
                <>
                  <K.Separator />
                  {widgetTemplates.map((t) => (
                    <K.Item key={`t${t.id}`} onClick={() => setTimeout(() => applyTeamTemplate(t), 0)} onPointerEnter={() => setLook({ kind: "team", t })} onFocus={() => setLook({ kind: "team", t })} title={t.description}>
                      <LayoutTemplate aria-hidden /> {t.name}…
                    </K.Item>
                  ))}
                </>
              )}
              {widget.template === "number" && widget.id && <NumberLookMenu K={K} widget={widget} change={change} setLook={setLook} />}
              {(widget.template === "line" || widget.template === "bars") && (
                <>
                  <K.Separator />
                  <K.CheckboxItem onPointerEnter={() => setLook(null)} checked={widget.settings.showTarget !== false} onCheckedChange={() => toggle("showTarget")}>Show target band</K.CheckboxItem>
                  {widget.template === "line" && !missingQuestion(["forecast"], data.plan) && <K.CheckboxItem onPointerEnter={() => setLook(null)} checked={!!widget.settings.showForecast} onCheckedChange={() => toggle("showForecast")}>Show forecast</K.CheckboxItem>}
                  <K.Separator />
                  {/* Plain items, as for Change view: a radio group does not fire inside this nested submenu. */}
                  {([["On hover", undefined], ["On the chart", "chart"], ["Off", "off"]] as const).map(([text, mode]) => (
                    <K.Item key={text} onPointerEnter={() => setLook(null)} onClick={() => showNotes(mode)} aria-current={widget.settings.showNotes === mode ? "true" : undefined}>
                      <Check aria-hidden className={widget.settings.showNotes === mode ? "" : "invisible"} /> Show notes: {text}
                    </K.Item>
                  ))}
                </>
              )}
            </div>
            {/* The widget as it would look: a built-in redraws this card's own metrics and settings, which the
                viewer sees already; a team template draws Sample Data, since its words come from another widget. */}
            {look && (
              <div aria-hidden className="hidden w-[18rem] flex-col justify-center gap-2 border-l border-border p-3 md:flex">
                {look.kind === "builtin"
                  ? <Preview widget={{ ...widget, template: look.id }} data={data} size={TEMPLATES[look.id].size} width={256} />
                  : <TemplatePreview template={look.t} viewer={data.viewer} numberStyle={data.numberStyle} width={256} />}
                <p className="text-xs text-muted-foreground">{look.kind === "builtin" ? TEMPLATES[look.id].blurb : look.t.description || "Drawn with sample data."}</p>
              </div>
            )}
          </K.SubContent>
        </K.Sub>
      )}
      {widget.template === "what-changed" && editable && widget.id && <ChangeWindowMenu K={K} widget={widget} change={change} />}
      {widget.template === "variance-table" && editable && widget.id && <VarianceMenu K={K} widget={widget} change={change} />}
      {widget.template === "goals-heatmap" && editable && widget.id && (
        // The one rhythm the grid draws (spec 0124): Goals that check in at another rhythm are not drawn in it.
        <K.Sub>
          <K.SubTrigger className="min-h-11"><Scale /> Show Goals checked in</K.SubTrigger>
          <K.SubContent>
            {([["week", "Weekly"], ["month", "Monthly"], ["quarter", "Quarterly"]] as const).map(([way, label]) => (
              <K.Item key={way} className="min-h-11" onClick={() => change({ settings: { ...widget.settings, heatmapPeriod: way } })}>
                <Check aria-hidden className={widget.settings.heatmapPeriod === way ? "" : "invisible"} /> {label}
              </K.Item>
            ))}
          </K.SubContent>
        </K.Sub>
      )}
      {widget.template === "slope" && editable && widget.id && (
        <K.Sub>
          <K.SubTrigger><Scale /> Compare</K.SubTrigger>
          <K.SubContent>
            {SLOPE_WAYS.map(([way, label]) => {
              const on = (widget.settings.slope ?? "auto") === way;
              return (
                <K.Item key={way} onClick={() => change({ settings: { ...widget.settings, slope: way } })}>
                  <Check aria-hidden className={on ? "" : "invisible"} /> {label}
                </K.Item>
              );
            })}
          </K.SubContent>
        </K.Sub>
      )}
      {m && templateOf(widget).kind === "metric" && (editable || mayCompare) && widget.id && (
        <ComparisonsMenu K={K} metric={m} targets={data.targets[m.id]} settings={widget.settings} onChange={(settings) => change({ settings })} />
      )}
      {m && SHOWN_BY.includes(widget.template) && editable && widget.id && displayPeriodsFor(m.period).length > 0 && (
        <K.Sub>
          <K.SubTrigger><CalendarRange /> Show by</K.SubTrigger>
          <K.SubContent className="max-w-72">
            <K.Item onClick={() => setDisplay(undefined)}>
              <Check aria-hidden className={!widget.settings.display ? "" : "invisible"} /> {DISPLAY_LABEL[m.period]} (its own)
            </K.Item>
            {displayPeriodsFor(m.period).map((d) => (
              <K.Item key={d} disabled={!combines(m)} onClick={() => setDisplay(d)}>
                <Check aria-hidden className={widget.settings.display === d ? "" : "invisible"} /> {DISPLAY_LABEL[d]}
              </K.Item>
            ))}
            {/* A rate cannot be added up: say why, and where its Aggregation is changed. */}
            {!combines(m) && <p className="px-2 py-1.5 text-xs text-muted-foreground">{NOT_COMBINED} Change it under Edit details on the Metric&apos;s page.</p>}
          </K.SubContent>
        </K.Sub>
      )}
      {/* A list of Metrics may be "all Metrics tagged X" (spec 0038): each viewer sees the tagged Metrics they may see themselves. */}
      {editable && widget.id && takesTagSource(widget) && (data.tags?.length ?? 0) > 0 && (
        <K.Sub>
          <K.SubTrigger><Tags /> Metrics by Tag</K.SubTrigger>
          <K.SubContent className="max-h-72 max-w-72 overflow-y-auto">
            {data.tags!.map((t) => (
              <K.Item key={t.id} onClick={() => change({ settings: { ...widget.settings, tagSource: { id: t.id } }, metricIds: [] })}>
                <Check aria-hidden className={widget.settings.tagSource?.id === t.id ? "" : "invisible"} /> All Metrics tagged {t.name}
              </K.Item>
            ))}
            {widget.settings.tagSource && widget.metric_ids.length > 0 && (
              <>
                <K.Separator />
                <K.Item title="These Metrics will be shown to everyone this dashboard is shared with." onClick={stopFollowingTag}>Keep today&apos;s Metrics, stop following the Tag</K.Item>
              </>
            )}
          </K.SubContent>
        </K.Sub>
      )}
      {editable && widget.id && !isLayout && !isNote && <K.Item onClick={() => openPanel("title")}><PencilLine /> Title…</K.Item>}
      {editable && widget.id && widgetList(widget) && <K.Item onClick={() => setTimeout(() => setMetricsOpen(true), 0)}><ListChecks /> Metrics…</K.Item>}
      {/* Once the menu has closed, so the focus lands in the form. */}
      {editable && mayWriteNote && <K.Item onClick={() => setTimeout(() => setWriting(true), 0)}><PencilLine /> Edit words…</K.Item>}
      {isStory && editable && widget.id && <K.Item onClick={() => openPanel("story")}><PencilLine /> Edit Finding…</K.Item>}
      {widget.id && <K.Item onClick={() => openPanel("versions")}><GitBranch /> Versions…</K.Item>}
      {hasTakeaway && <K.Item onClick={() => setTimeout(() => setTakeawayOpen(true), 0)}><Lightbulb /> Takeaway…</K.Item>}
      {!isLayout && <WidgetKeepMenu
        K={K as unknown as KeepMenuKit}
        targets={targets}
        saved={!!widget.id}
        canSaveTemplate={!isLayout && !isNote}
        hasDesign={!!ownDesign}
        onAddToDashboard={(d) => start(async () => { if (told(await placeWidgetAsking(d.id, source), "Not added")) return; toast.success(`Added to ${d.name}`); })}
        onAddToDeck={() => setTimeout(() => setDeckOpen(true), 0)}
        onSaveWidget={() => openPanel("save")}
        onSaveTemplate={() => setTimeout(() => setSaveTemplateOpen(true), 0)}
        onSaveDesign={() => ownDesign && downloadDesign(duplicateAsDesign(widget, ownDesign))}
        onDownloadDesign={() => ownDesign && downloadDesign(ownDesign)}
      />}
      {/* An Offered Metric's page (read-only) holds this Workspace's own notes and questions about it; only a live tile read as `member` has a page. */}
      {offeredPages.map((o) => <K.Item key={`o${o.id}`} onClick={() => router.push(`/metrics/offered/${o.id}#notes`)}><MessageCircleQuestion /> Notes and questions{offeredPages.length > 1 ? ` on ${o.name}` : ""}…</K.Item>)}
      {ms.map((x) => <K.Item key={`q${x.id}`} onClick={() => openQuickLook(x.slug)}><PanelRightOpen /> Quick look{ms.length > 1 ? ` at ${x.name}` : ""}</K.Item>)}
      {ms.map((x) => <K.Item key={x.id} onClick={() => router.push(`/metrics/${x.slug}`)}><ExternalLink /> Open {ms.length > 1 ? x.name : "metric"}</K.Item>)}
      {editable && widget.id && (
        <>
          <K.Separator />
          <K.Item onClick={() => start(async () => { told(await removeWidget(widget.id!), "Not removed"); })} className="text-destructive"><Trash2 /> Remove from dashboard</K.Item>
        </>
      )}
    </>
  );

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger
          ref={frame}
          style={widgetScaleStyle(scale)}
          className={cn("stock group/widget @container/frame flex h-full flex-col overflow-hidden rounded-[var(--radius-card)]", noteCardClass(widget), (panel || writing) && "outline-2 outline-offset-2 outline-ring", className)}
          onContextMenuCapture={() => { setPeriod(null); setRow(null); }}
        >
          <WidgetScaleProvider value={scale}>
          <HeaderStatusProvider value={setStatus}>
          <TakeawayHostProvider value={takeawayHost}>
          <ObservationDetailsProvider value={details}>
          {writing && mayWriteNote ? (
            <NoteEditor widget={widget} pending={pending} onCancel={() => setWriting(false)} onSave={saveNote} />
          ) : (<>
          <div className={cn("flex items-center gap-2 px-4 pt-3 pb-1 max-[420px]:flex-wrap", dragHandle && "widget-drag cursor-grab active:cursor-grabbing")}>
            {dragHandle && <GripVertical aria-hidden className="-ml-2 size-3.5 max-[420px]:hidden text-muted-foreground opacity-0 group-hover/widget:opacity-100" />}
            {/* On a small phone the title takes the first line (two lines at most) with the menu beside it, and the status chip and
                buttons wrap under it, so no title is cut to "R..." (#1123). */}
            <span className={cn("widget-text-sm truncate font-semibold max-[420px]:order-1 max-[420px]:line-clamp-2 max-[420px]:min-w-0 max-[420px]:flex-[1_1_calc(100%-3.5rem)] max-[420px]:whitespace-normal max-[420px]:break-words", isNote && NOTE_HEADING, isNote && "min-w-0")}>{title}</span>
            {status && <span className={cn("shrink-0 max-[420px]:order-3", HEADER_FITS.showHeader)}><TargetChip {...status} /></span>}
            {/* It keeps drawing an Archived Metric's history, and says that no new values come (GLOSSARY: Archived Metric). */}
            {ms.some(isArchived) && <span title={ms.length > 1 ? "Some of its Metrics are archived: they take no new values." : "Its Metric is archived: it takes no new values."} className="widget-text-xs flex shrink-0 items-center gap-1 text-muted-foreground"><Archive aria-hidden className="size-[1.15em]" /> Archived</span>}
            <OpenActionsButton slugs={ms.map((x) => x.slug)} actions={open} notes={notes} about={called} />
            <DropdownMenu>
              <DropdownMenuTrigger ref={menuButton} aria-label={`Options for ${called}`} className="ml-auto -mr-1.5 flex size-8 max-md:size-11 max-md:-my-1.5 max-[420px]:order-2 items-center justify-center rounded-[var(--radius-control)] text-muted-foreground opacity-60 group-hover/widget:opacity-100 hover:bg-muted focus-visible:opacity-100 data-popup-open:opacity-100" onMouseDown={(e) => e.stopPropagation()}>
                <MoreHorizontal className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">{items(DM)}</DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-1.5 px-4 pb-3">
            {/* A size container: values and story words scale with the card, from phone to wall screen. */}
            <div className="@container min-h-0 flex-1">
            {unwritten && mayWriteNote ? <NoteStart onClick={() => setWriting(true)} /> : <WidgetBody lazy={lazy} forPerson widget={widget} data={data} onPointContext={(_, p) => setPeriod(p)} onRowContext={(_, label, p) => { setPeriod(p); setRow(label); }} />}
            </div>
            {/* "All Metrics tagged X": what it follows and, when the viewer sees more than it draws, where to see them all. */}
            {widget.settings.tagView?.name && (
              <p className="widget-text-xs flex flex-wrap items-center gap-x-2 text-muted-foreground">
                <span>Metrics tagged {widget.settings.tagView.name}</span>
                {widget.settings.tagView.more > 0 && <Link href={`/metrics?tag=${encodeURIComponent(widget.settings.tagView.name)}`} className="underline underline-offset-2">and {widget.settings.tagView.more} more</Link>}
              </p>
            )}
            {m && templateOf(widget).kind === "metric" && !isCalmNumber(widget) && <CompareStrip metric={m} data={data} keys={widget.settings.compare ?? DEFAULT_COMPARE} target={widget.settings.compareTarget} full={widget.settings.fullPeriods} />}
          </div>
          </>)}
          </ObservationDetailsProvider>
          </TakeawayHostProvider>
          </HeaderStatusProvider>
          </WidgetScaleProvider>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-56">{items(CM)}</ContextMenuContent>
      </ContextMenu>

      <FullScreenDialog open={maximised} onOpenChange={setMaximised} name={called} returnFocus={menuButton}><ReadOnlyFrame widget={widget} data={data} titleInDialog /></FullScreenDialog>
      {slotFill.dialog}{confirmDialog}
      {metricsOpen && widget.id && <WidgetMetricsPanel widgetId={widget.id} title={title} onClose={() => setMetricsOpen(false)} />}
      {deckOpen && widget.id && <AddToDeckDialog widgetId={widget.id} open={deckOpen} onOpenChange={setDeckOpen} />}
      {saveTemplateOpen && widget.id && <SaveTemplateDialog widget={widget as Widget} data={data} onClose={() => setSaveTemplateOpen(false)} />}
      {/* Every window of a Widget is a Slide-over, so none covers other cards or leaves the screen (docs/guides/side-panel.md). */}
      {panel === "history" && m && <HistoryWindow metric={m} data={data} onClose={() => setPanel(null)} />}
      {panel === "ask" && m && (
        <SlideOverWindow title="Ask or assign" description={m.name} short onClose={() => { setPanel(null); setPeriod(null); setRow(null); }}>
          <AskPanel
            row={row}
            initialKind={kind}
            metric={m}
            data={data}
            initialPeriod={period}
            onDone={(id, who, asked) => {
              setPanel(null);
              setPeriod(null);
              setRow(null);
              toast.success(`${asked === "task" ? "Task" : "Question"} put to ${who}`, { action: { label: "Open thread", onClick: () => router.push(`/actions/${id}`) } });
            }}
          />
        </SlideOverWindow>
      )}
      {panel === "history" && m && <HistoryWindow metric={m} data={data} onClose={() => setPanel(null)} />}
      <WidgetWindows
        panel={panel}
        widget={widget}
        data={data}
        metric={m}
        called={called}
        suggested={isNote ? called : title ?? "My widget"}
        onClose={() => setPanel(null)}
        onChange={(patch) => start(async () => { if (told(await updateWidget(widget.id!, patch), "Not saved")) return; setPanel(null); })}
        onSaveWidget={(name) => start(async () => { if (told(await saveToPool(source, name), "Not saved")) return; setPanel(null); toast.success("Saved to My Widgets", { description: "Add it to any dashboard with Add widget." }); })}
        onRestored={() => router.refresh()}
      />
    </>
  );
}

// Adapters so one item list renders in both menu kinds.
const CM = { Item: ContextMenuItem, Separator: ContextMenuSeparator, Sub: ContextMenuSub, SubTrigger: ContextMenuSubTrigger, SubContent: ContextMenuSubContent, RadioGroup: ContextMenuRadioGroup, RadioItem: ContextMenuRadioItem, CheckboxItem: ContextMenuCheckboxItem };
const DM = { Item: DropdownMenuItem, Separator: DropdownMenuSeparator, Sub: DropdownMenuSub, SubTrigger: DropdownMenuSubTrigger, SubContent: DropdownMenuSubContent, RadioGroup: DropdownMenuRadioGroup, RadioItem: DropdownMenuRadioItem, CheckboxItem: DropdownMenuCheckboxItem } as unknown as typeof CM;

/** How many periods of a Metric have a value, in words: "1 day on record", "12 months on record". */
export function periodsOnRecord(count: number, period: string) {
  return `${count} ${period}${count === 1 ? "" : "s"} on record`;
}

/** A Widget's smaller side panels: its title, its Finding, its Versions and the name it is kept under. */
function WidgetWindows({ panel, widget, data, metric, called, suggested, onClose, onChange, onSaveWidget, onRestored }: {
  panel: Panel;
  widget: React.ComponentProps<typeof StoryEditor>["widget"] & React.ComponentProps<typeof WidgetTitleEditor>["widget"] & { id?: number };
  data: CanvasData;
  metric: CanvasData["metrics"][number] | undefined;
  called: string;
  suggested: string;
  onClose: () => void;
  onChange: (patch: Parameters<typeof updateWidget>[1]) => void;
  onSaveWidget: (name: string) => void;
  onRestored: () => void;
}) {
  if (panel === "save") return <SlideOverWindow title="Save to My Widgets" description={called} short onClose={onClose}><SaveWidgetForm suggested={suggested} onSave={onSaveWidget} /></SlideOverWindow>;
  if (!widget.id) return null;
  if (panel === "title") return <SlideOverWindow title="Title" description={called} short onClose={onClose}><WidgetTitleEditor widget={widget} data={data} onSave={(title) => onChange({ title })} /></SlideOverWindow>;
  if (panel === "story" && metric) return <SlideOverWindow title="Edit Finding" description={called} onClose={onClose}><StoryEditor widget={widget} data={data} m={metric} onSave={(settings) => onChange({ settings })} /></SlideOverWindow>;
  if (panel === "versions") return <SlideOverWindow title="Versions" description={called} onClose={onClose}><VersionsPanel type="widget" id={widget.id} people={data.people} onRestored={onRestored} hideTitle /></SlideOverWindow>;
  return null;
}

/** "Save as… Widget": the name it is kept under. */
function SaveWidgetForm({ suggested, onSave }: { suggested: string; onSave: (name: string) => void }) {
  const [name, setName] = useState(suggested);
  const id = useId();
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onSave(name.trim()); }}>
      <Field className="gap-1">
        <FieldLabel htmlFor={id}>Name</FieldLabel>
        <Input id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} autoFocus />
      </Field>
      <Button type="submit" className="w-full" disabled={!name.trim()}>Save</Button>
    </form>
  );
}

function HistoryWindow({ metric, data, onClose }: { metric: CanvasData["metrics"][number]; data: CanvasData; onClose: () => void }) {
  return (
    <SlideOverWindow title={`History of ${metric.name}`} description={periodsOnRecord(data.series[metric.slug]?.length ?? 0, metric.period)} onClose={onClose}>
      <HistoryPanel metricId={metric.id} data={data} />
    </SlideOverWindow>
  );
}

function HistoryPanel({ metricId, data }: { metricId: number; data: CanvasData }) {
  const m = data.metrics.find((x) => x.id === metricId)!;
  const [h, setH] = useState<{ observations: Observation[]; actions: Action[]; superseded: { id: number; period_start: string; value: number; superseded_at: string; change: string; submitter_id: string | null; entered_by?: string | null }[]; notes: Record<string, ShownNote[]> } | null>(null);
  useEffect(() => {
    getHistory(metricId).then((r) => setH(r as never));
  }, [metricId]);
  const people = Object.fromEntries(data.people.map((p) => [p.id, p]));
  return (
    // Edge to edge in the panel, whose own box scrolls and pads.
    <div className="-mx-4">
      <div className="border-b px-3 pb-3">
        <div><LazyMetricChart provisional={data.provisional?.[m.id]} metric={m} points={data.series[m.slug] ?? []} height={120} markers={h?.actions.map((a) => a.period_start)} yearStart={data.yearStart} numberStyle={data.numberStyle} /></div>
      </div>
      {h && <HistoryNotes notes={h.notes} metric={m} yearStart={data.yearStart} numberStyle={data.numberStyle} />}
      <div className="border-b p-3"><CompareTable metric={m} resolve={resolverFrom(data.metrics, data.series, data)} targets={data.targets[m.id]} compact yearStart={data.yearStart} numberStyle={data.numberStyle} attainmentMethod={data.attainmentMethod} /></div>
      {h && h.actions.length > 0 && (
        <div className="border-b p-3">
          <div className="mb-1 text-xs font-medium text-muted-foreground">Questions and tasks</div>
          {h.actions.map((a) => (
            <ActionThreadRow key={a.id} id={a.id} status={a.status} kind={a.kind} className="text-xs">
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{approvalQuestionForWeb(a.question)}</span>
              <span className="text-muted-foreground">{periodLabel(a.period_start, m.period, data.yearStart, true)}</span>
              <span className="text-muted-foreground">{people[a.assignee_id]?.name.split(" ")[0]}</span>
            </ActionThreadRow>
          ))}
        </div>
      )}
      {h && h.superseded.length > 0 && (
        <div className="border-b p-3">
          <div className="mb-1 text-xs font-medium text-muted-foreground">Superseded values</div>
          <ul className="space-y-0.5 text-xs">
            {h.superseded.slice(0, 8).map((x) => (
              <li key={x.id} className="flex gap-2">
                <span className="text-muted-foreground">{periodLabel(x.period_start, m.period, data.yearStart, true)}</span>
                <span className="fig line-through">{formatValue(m, Number(x.value), data.numberStyle)}</span>
                <span className="ml-auto text-muted-foreground">{x.change === "deleted" ? "removed" : "replaced"} <RelativeTime at={x.superseded_at} /></span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Table className="text-xs">
        <TableBody>
          {!h && <TableRow><TableCell className="p-3 text-muted-foreground">Loading…</TableCell></TableRow>}
          {h?.observations.slice(0, 60).map((o) => (
            <TableRow key={o.id}>
              <TableCell className="py-1.5 pl-3 whitespace-normal text-muted-foreground">{periodLabel(o.period_start, m.period, data.yearStart, true)}</TableCell>
              <TableCell className="fig py-1.5">
                {formatValue(m, Number(o.value), data.numberStyle)}
                {o.forecast && <span className="ml-1 text-muted-foreground">(forecast)</span>}
                {o.original_value !== null && <span className="ml-1 text-muted-foreground line-through">{formatValue(m, Number(o.original_value), data.numberStyle)}</span>}
              </TableCell>
              <TableCell className="py-1.5 whitespace-normal text-muted-foreground">{SOURCE_LABEL[o.source as keyof typeof SOURCE_LABEL] ?? o.source}</TableCell>
              <TableCell className="py-1.5 pr-3 text-right whitespace-normal text-muted-foreground">
                {o.submitter_id ? people[o.submitter_id]?.name.split(" ")[0] : ""}
                {/* A Filled-in Value: who typed it. The core sends no ids to a Guest (metricHistory), so nothing shows for them. */}
                {o.entered_by && <span className="block">entered by {people[o.entered_by]?.name.split(" ")[0] ?? "someone"}</span>}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function AskPanel({ initialKind, metric, data, initialPeriod, row, onDone }: { initialKind: ActionKind; metric: CanvasData["metrics"][number]; data: CanvasData; initialPeriod: string | null; row: string | null; onDone: (id: number, who: string, kind: ActionKind) => void }) {
  // Its own state: the side panel reads its content once.
  const [kind, setKind] = useState(initialKind);
  const pts = [...(data.series[metric.slug] ?? [])].reverse();
  // Oneself is offered too, last. Contacts are not asked in threads.
  const candidates = [...data.people.filter((p) => p.id !== data.viewer && !p.contact), ...data.people.filter((p) => p.id === data.viewer)];
  // Only people who can see the Metric are offered: the core refuses asking anyone else, so the list never invites it.
  const [seeing, setSeeing] = useState<Set<string> | null>(null);
  useEffect(() => { void peopleWhoSee(metric.id, candidates.map((p) => p.id)).then((ids) => setSeeing(new Set(ids)), () => setSeeing(new Set())); }, [metric.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const others = seeing ? candidates.filter((p) => seeing.has(p.id)) : candidates;
  // Empty on a Metric with no value yet: the core then takes the running period, by the Workspace's day.
  const [period, setPeriod] = useState(initialPeriod ?? pts[0]?.period ?? "");
  // Default recipient: whoever reports the metric, else its owner.
  const preferred = [...(data.submitters[metric.id] ?? []), metric.owner_id].find((id) => id !== data.viewer);
  const [chosen, setAssignee] = useState(preferred ?? others[0]?.id);
  const toMe = (id: string | undefined) => id !== undefined && id === data.viewer;
  const assignee = others.some((p) => p.id === chosen) ? chosen : others[0]?.id;
  const draft = (p: string, kind: ActionKind) => {
    const label = p ? periodLabel(p, metric.period, data.yearStart) : "the current period";
    // About one row of a breakdown: "What happened with France in October 2026?"
    if (row) return kind === "task" ? `Look into ${row} for ${metric.name.toLowerCase()} in ${label}` : `What happened with ${row} in ${metric.name.toLowerCase()}, ${label}?`;
    const v = pts.find((x) => x.period === p)?.value;
    const off = health(judgedAgainst(metric, p, data.targets[metric.id]), v) === "bad";
    const word = metric.polarity === "lower" ? "high" : "low";
    if (kind === "task") return off ? `Find out why ${metric.name.toLowerCase()} is so ${word} in ${label} and fix it` : `Look into ${metric.name.toLowerCase()} for ${label}`;
    return off ? `Why is ${metric.name.toLowerCase()} so ${word} in ${label}?` : `What happened with ${metric.name.toLowerCase()} in ${label}?`;
  };
  const [text, setText] = useState(draft(period, kind));
  const [due, setDue] = useState("");
  const [via, setVia] = useState<ConnectorId | "">("");
  const [readers, setReaders] = useState<string>("");
  const [pending, start] = useTransition();
  const fieldId = useId();
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const id = await assignInPlace({ metricId: metric.id, period, assigneeId: assignee!, kind, text, due: kind === "task" ? due : null, breakdownLabel: row, via: via || null, readGroupId: readers ? Number(readers) : null });
          if (told(id, kind === "task" ? "No Task assigned" : "No Question asked")) return;
          onDone(id, toMe(assignee) ? "you" : others.find((p) => p.id === assignee)?.name.split(" ")[0] ?? "", kind);
        });
      }}
    >
      {/* One of the two stays chosen: pressing the chosen one again changes nothing. */}
      <ToggleGroup aria-label="Question or task" value={[kind]} onValueChange={(v) => { if (v[0]) { setKind(v[0] as ActionKind); setText(draft(period, v[0] as ActionKind)); } }} variant="outline" spacing={0} className="w-full">
        {(["question", "task"] as const).map((k) => <ToggleGroupItem key={k} value={k} className="flex-1 capitalize">{k}</ToggleGroupItem>)}
      </ToggleGroup>
      {row && <p className="text-xs text-muted-foreground">About <span className="font-medium text-foreground">{row}</span> in the breakdown</p>}
      <div className="grid grid-cols-2 gap-2 max-[359px]:grid-cols-1">
        <Field className="gap-1">
          <FieldLabel htmlFor={`${fieldId}-period`}>About</FieldLabel>
          <NativeSelect id={`${fieldId}-period`} value={period} onChange={(e) => { setPeriod(e.target.value); setText(draft(e.target.value, kind)); }} className="w-full">
            {pts.length === 0 && <NativeSelectOption value="">The current period, no value yet</NativeSelectOption>}
            {pts.slice(0, 36).map((p) => <NativeSelectOption key={p.period} value={p.period}>{periodLabel(p.period, metric.period, data.yearStart, true)}, {formatValue(metric, p.value, data.numberStyle)}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
        <Field className="gap-1">
          <FieldLabel htmlFor={`${fieldId}-who`}>{kind === "task" ? "Assign to" : "Ask"}</FieldLabel>
          <NativeSelect id={`${fieldId}-who`} value={assignee} onChange={(e) => setAssignee(e.target.value)} className="w-full">
            {others.map((p) => <NativeSelectOption key={p.id} value={p.id}>{toMe(p.id) ? "Me" : p.name.split(" ")[0]}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
      </div>
      <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} autoFocus />
      {kind === "task" && (
        <Field className="gap-1">
          <FieldLabel htmlFor={`${fieldId}-due`}>Due</FieldLabel>
          <Input id={`${fieldId}-due`} type="date" value={due} min={format(new Date(), "yyyy-MM-dd")} onChange={(e) => setDue(e.target.value)} />
        </Field>
      )}
      <div className="grid grid-cols-2 gap-2 max-[359px]:grid-cols-1">
        <Field className="gap-1">
          <FieldLabel htmlFor={`${fieldId}-readers`}>Who can read</FieldLabel>
          <NativeSelect id={`${fieldId}-readers`} value={readers} onChange={(e) => setReaders(e.target.value)} className="w-full">
            <NativeSelectOption value="">Everyone</NativeSelectOption>
            {data.groups.map((g) => <NativeSelectOption key={g.id} value={g.id}>{g.name} only</NativeSelectOption>)}
          </NativeSelect>
        </Field>
        <Field className="gap-1">
          <FieldLabel htmlFor={`${fieldId}-via`}>Send via</FieldLabel>
          <NativeSelect id={`${fieldId}-via`} value={via} onChange={(e) => setVia(e.target.value as ConnectorId | "")} className="w-full">
            <NativeSelectOption value="">{toMe(assignee) ? "My choice" : `${others.find((p) => p.id === assignee)?.name.split(" ")[0] ?? "Their"}’s choice`}</NativeSelectOption>
            {/* Teams is not among the ways picked for one message here (spec 0076). */}
            {(data.ticketsOffered ? CONNECTOR_IDS : CHOOSABLE_CONNECTOR_IDS).filter((c) => c !== "teams").map((c) => <NativeSelectOption key={c} value={c}>{CONNECTORS[c].label}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
      </div>
      <Button type="submit" className="w-full" disabled={pending || !seeing || !text.trim() || !assignee}>{kind === "task" ? "Assign task" : "Send question"}</Button>
    </form>
  );
}
