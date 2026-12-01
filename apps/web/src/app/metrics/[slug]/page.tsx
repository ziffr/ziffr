// A Metric's page (GLOSSARY: Metric, Comparison, Target Series, Observation, Action, Workflow): its numbers first,
// then one tab each for analyses, targets, history and how values arrive, instead of one long scroll.
import { tagsLeftOffEntry } from "@ziffr/core/pack-tags";
import { approvalQuestionForWeb } from "@ziffr/core/approval-question";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Lock, MessageSquare, Sigma } from "lucide-react";
import { getAllSeries, getAttainmentMethod, getBreakdowns, getLastValues, getNumberStyle, getProfiles, getSeriesValues, getToday, getYearStart } from "@/lib/data";
import { ATTAINMENT_METHOD_LABEL, attainmentMethodNote, methodFor } from "@ziffr/core/attainment-method";
import { CompareTable } from "@/components/compare-table";
import { attainmentShown, attainmentText, gapText, resolverFrom, summary } from "@ziffr/core/compare";
import { inputsProblem, withoutUnseenInputs } from "@ziffr/core/formula";
import { CALCULATION_NOTE_LABEL } from "@ziffr/core/calculation-note";
import { CalculationDisclosure, CalculationWords } from "@/components/calculation-note";
import { TargetsEditor } from "./series-form";
import { MetricTabs } from "./metric-tabs";
import { CalculatedValues, LatestNote, NoteHead, RowWithNote, metricNotes, noteSpan } from "./metric-notes";
import { ArchivedNote } from "./archived-note";
import { RetentionBox } from "./retention-box";
import { canArchiveMetric } from "@ziffr/core/archived-metrics";
import { NoOwnTargets, NoValues, TargetsExplained, aboutKind, targetNote } from "./about-total";
import { periodChoices } from "../period-choices";
import { TotalPanel } from "./total-panel";
import { handOverChoices } from "@ziffr/core/metric-owner";
import { HandOver } from "./hand-over";
import { canEditMetric } from "@ziffr/core/metrics";
import { otherNamesOfMetrics } from "@ziffr/core/submitted-names";
import { firstAsksFor } from "@ziffr/core/first-asks";
import { WhoSubmits } from "./who-submits";
import { StopNotes } from "./stop-notes";
import { SourcesEditor } from "./sources-editor";
import { EditDetails } from "./edit-details";
import { MetricTagChips, MetricTagsRow } from "./metric-tags";
import { countryCode } from "@/lib/countries";
import { currentActor, viewerId } from "@/lib/viewer";
import { metricExtras } from "@ziffr/core/page-data";
import { pastedValueIds } from "@ziffr/core/paste-values";
import { EnteredBy, ValueMarks } from "./value-marks";
import { can } from "@ziffr/core/actor";
import { submittingKeyNames } from "@ziffr/core/access-keys";
import { feedChoices, feedNames } from "@ziffr/core/feeds";
import { mcpAddress } from "@/lib/remote-mcp";
import { formatNumber, formatPercent, formatValue, POLARITY_LABEL, RULE_LABEL, SOURCE_LABEL, targetStatus } from "@ziffr/core/format";
import { ASK_NOTE_DEFAULT, ASK_NOTE_LABEL, ASK_NOTE_SETTING } from "@ziffr/core/ask-note";
import { FORECAST_MIN_POINTS } from "@ziffr/core/forecast";
import { bestForecast, forecastTooWide, NO_FORECAST_WIDE, withTakeawayBand } from "@ziffr/core/methods/forecast-choice";
import { SEASON_LENGTH } from "@ziffr/core/suitability";
import { rankCorrelations } from "@ziffr/core/correlation";
import { AnalysisTab } from "./analysis-tab";
import { readyFor } from "@ziffr/core/analysis-picker";
import { CardMore, DetailPage, Figure, Figures, PageCard } from "@/components/page-templates";
import { SegmentLinks } from "@/components/segment-links";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { chartRange } from "./chart-range";
import { RecordValue } from "./record-value";
import { Person } from "@/components/avatar";
import { Badge } from "@/components/ui/badge";
import { MetricWorkspace } from "./workspace";
import { MetricToolbar } from "./metric-toolbar";
import { recordingOffer } from "@ziffr/core/record-own-value";
import { undoOffers } from "@ziffr/core/undo-offer";
import { UndoNotes } from "./undo-value-button";
import { fillInOffer, guestStandIns } from "@ziffr/core/fill-in-offer";
import { canAskNow } from "@ziffr/core/ask-now";
import { askingStops, nextPromptWays } from "@ziffr/core/prompt-preview";
import { MetricWorkflow } from "@/components/metric-workflow";
import { alertMeData } from "./alert-me";
import { RequestAccess } from "@/components/who-can-see";
import type { PeriodState, Workflow } from "@ziffr/core/types";
import { getGroups, getRawShares, readableActions, visibleDashboards, visibleMetricIds } from "@/lib/access";
import { isDemo } from "@/lib/auth";
import { visitorsMayChangeDemo } from "@/lib/demo-visit-action";
import { cn } from "@/lib/utils";
import { StatusDot } from "@/components/status";
import { Change, TargetChip } from "@/components/target-chip";
import { PERIOD_LABEL, periodLabel } from "@ziffr/core/periods";
import { moneyUnit } from "@ziffr/core/units";
import { workspaceProfile } from "@ziffr/core/workspace-settings";
import { NotApprovedMark, SoFarMark } from "@/views/approval-mark";
import { countView } from "@/lib/count-view";
import { periodRecordUrl } from "@/lib/period-record-url";
import { teamsPreview } from "@ziffr/core/teams-api";

// What the forecast and the analyses of a daily Metric work from.
const DAILY_WINDOW = 90;
const TABS = [
  { id: "overview", label: "Overview" },
  { id: "analysis", label: "Analysis" },
  { id: "targets", label: "Targets" },
  { id: "history", label: "History" },
  { id: "settings", label: "Description" },
] as const;
type Tab = (typeof TABS)[number]["id"];

/** The Breakdown the page shows: the period asked for in `bp` if it has one, else the latest, and whether its rows add up. */
function breakdownShown<R extends { value: number }>(byPeriod: Record<string, R[]>, bp: string | undefined, all: { period: string; value: number }[]) {
  const bdPeriods = Object.keys(byPeriod).sort();
  const bdPeriod = bp && byPeriod[bp] ? bp : bdPeriods[bdPeriods.length - 1];
  const bdRows = bdPeriod ? [...byPeriod[bdPeriod]].sort((a, b) => b.value - a.value) : [];
  const bdSum = bdRows.reduce((a, r) => a + r.value, 0);
  const bdTotal = all.find((p) => p.period === bdPeriod)?.value ?? null;
  // Rows that add up to nothing have no shares: 0 of 0 would show as "NaN %".
  const bdAdds = bdTotal !== null && bdSum !== 0 && Math.abs(bdSum - bdTotal) <= Math.abs(bdTotal) * 0.02;
  return { bdPeriods, bdPeriod, bdRows, bdSum, bdTotal, bdAdds };
}

/** One metric: its latest value, chart and comparisons, and tabs for analyses, targets, history and settings. */
/** The sentence under a just-created Metric: only for its owner and Editors, and only right after creating it. */
const createdNoteFor = (created: string | undefined, canEdit: boolean, actor: Parameters<typeof firstAsksFor>[0], id: number) => (created && canEdit ? firstAsksFor(actor, id) : Promise.resolve(null));

/** The sentence over a just-created Metric: a Derived Metric needs no values, so it says so instead of "no values yet". */
function CreatedNote({ derived, total, note, demo, tagsLeftOut }: { derived: boolean; total: boolean; note: string | null; demo: boolean; tagsLeftOut: string[] }) {
  return (
    <Card className="mb-3"><CardContent>
      <span className="font-medium">Metric created.</span>{" "}
      {total ? "It adds up other Metrics, so nobody is asked for it: a period has a sum once every one counted in it has a value." : derived ? "It is calculated from other Metrics, so nobody is asked for it: it has a value in each period its inputs do." : <>It has no values yet. {note}</>}
      {demo && !derived && <>{" "}<Link href="/connectors/sources" className="font-medium underline">Go to Sources</Link> to answer it.</>}
      {tagsLeftOut.length > 0 && <p className="mt-1">The Tag limits (10 per Metric, 200 in the Workspace) kept {tagsLeftOut.map((t) => `“${t}”`).join(", ")} off it. Merge or delete Tags that are not needed, then add them by hand.</p>}
    </CardContent></Card>
  );
}

/** What a person sees for a Metric that is not shared with them: who owns it, and a way to ask for access. */
function NotShared({ metric, owner }: { metric: { id: number; name: string }; owner?: { name: string } }) {
  return (
    <div className="mx-auto max-w-md rounded-[var(--radius-card)] border border-dashed border-border p-8 text-center text-sm">
      <Lock className="mx-auto mb-2 size-6 text-muted-foreground" />
      <p className="font-medium">{metric.name} isn’t shared with you</p>
      <p className="mt-1 text-muted-foreground">{owner ? `${owner.name} owns it.` : "Its owner can share it with you."}</p>
      <RequestAccess type="metric" id={metric.id} owner={owner?.name.split(" ")[0] ?? "the owner"} />
    </div>
  );
}

export default async function MetricPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ vs?: string; created?: string; bp?: string; full?: string; tab?: string; suggest?: string; basis?: string; range?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const tab: Tab = TABS.some((t) => t.id === sp.tab) ? (sp.tab as Tab) : "overview";
  // Links inside a tab keep the tab; everything else about the page is in its own parameter.
  const at = (extra: Record<string, string> = {}) => `?${new URLSearchParams({ ...(tab === "overview" ? {} : { tab }), ...extra })}`;
  const [{ metrics, series, targets: aimedTargets, condensed }, people, viewer, demo, yearStart, numberStyle, attainmentMethod, today] = await Promise.all([getAllSeries(), getProfiles(), viewerId(), isDemo(), getYearStart(), getNumberStyle(), getAttainmentMethod(), getToday()]);
  // Where visitors may change the demo (spec 0051) a Metric is archived and brought back there too; the core refuses the seed's own.
  const demoChanges = demo && (await visitorsMayChangeDemo());
  const metric = metrics.find((m) => m.slug === slug);
  if (!metric) notFound();
  const visible = await visibleMetricIds(viewer, metrics);
  const peopleById = Object.fromEntries(people.map((p) => [p.id, p]));

  const all = series[slug] ?? [];
  const points = metric.period === "day" ? all.slice(-DAILY_WINDOW) : all;
  const fc = bestForecast(points, metric.period, SEASON_LENGTH[metric.period]);
  // The band drawn on the chart is the range the forecast Takeaway writes for the same period: one range, in the picture and in the words.
  const fcBand = fc ? withTakeawayBand(fc.points) : null;
  const last = all[all.length - 1];
  const prev = all[all.length - 2];
  const change = last && prev && prev.value !== 0 ? (last.value - prev.value) / Math.abs(prev.value) : null;

  // Show the numbers: `?basis=values` keeps the older comparison on the values as they are (spec 0041).
  const byValue = sp.basis === "values";
  const [basisChoice, keepBasis] = basisOf(byValue);
  // What the page works from where words come out of it: a Metric this person does not see has no name there.
  const named = metrics.map((m) => (visible.has(m.id) ? m : { ...m, name: "a Metric not shared with you" }));
  const seenMetrics = metrics.filter((m) => visible.has(m.id));
  // What is handed to the parts of the page: a formula names only Metrics this person sees (rule 3).
  const sent = new Map(withoutUnseenInputs(metrics, new Set(seenMetrics.map((m) => m.slug))).map((m) => [m.id, m]));
  const shown = sent.get(metric.id)!;
  // Metrics of every period, each on its common period with this one (spec 0019); those kept to their own period say why.
  const resolve = resolverFrom(named, series, { targets: aimedTargets, condensed, yearStart });
  const { ranked, leftOut } = rankCorrelations(metric, seenMetrics, resolve, { yearStart, basis: basisChoice });
  const notCombined = [...new Set(leftOut.filter((l) => l.why === "not-combined" || l.why === "too-much").map((l) => l.reason))];
  const correlations = ranked.map((c) => ({ ...c, metric: sent.get(c.metric.id)! }));
  const partner = correlations.find((c) => c.metric.slug === sp.vs) ?? correlations[0];
  // The analyses ready for this Metric are worked out only for its Analysis tab.

  if (!visible.has(metric.id)) return <NotShared metric={{ id: metric.id, name: metric.name }} owner={peopleById[metric.owner_id]} />;
  const actor = await currentActor();
  const ready = tab === "analysis" ? await readyFor(actor, metric.id) : [];
  // Only a Metric this person sees is counted (the refusal above returns first); a number, never a person.
  void countView(actor, { kind: "metric", id: metric.id });
  const [actions, extras, dashboards, shares, groups, keyNames, choices, askable, profile, archivable, record, alertMe] = await Promise.all([
    readableActions(viewer, { metricId: metric.id }),
    metricExtras(actor, metric.id, metric.period),
    visibleDashboards(viewer),
    getRawShares(),
    getGroups(),
    // Which program sent a value: the names of the Access Keys behind this Metric's values (spec 0002).
    submittingKeyNames(actor, metric.id),
    feedChoices(actor),
    // Ask me now is for the owner who also submits it (spec 0021).
    canAskNow(actor, metric.id),
    // Its currency is the unit Edit details proposes when the Metric becomes a money one (spec 0022).
    workspaceProfile(actor),
    // Owners, Admins and its owner archive it and bring it back (GLOSSARY: Archived Metric).
    canArchiveMetric(actor, metric.id),
    // Record a value is for someone who submits the Metric; the offer is null for everyone else (ticket #521).
    recordingOffer(actor, metric.id),
    alertMeData({ id: metric.id, name: metric.name }, demo),
  ]);
  const { tokens, workflows, workflowId, state: wfState, period: wfPeriod, pending, soFar = [] } = extras; const [fillIn, guestStandIn, undo] = await Promise.all([metric.formula ? null : fillInOffer(actor, metric.id, wfPeriod), guestStandIns(actor, metric.id), undoOffers(actor, metric.id)]);
  const markers = [...new Set(actions.map((a) => a.period_start))];
  // Breakdown (GLOSSARY: Breakdown): any uploaded period, the latest by default.
  const bdByPeriod = (await getBreakdowns([metric.id]))[metric.id] ?? {};
  const { targets, projections } = await getSeriesValues([metric.id]);
  const kind = await aboutKind(actor, metric, { archivable, yearStart, seen: seenMetrics, pending, latest: last?.period, own: targets, aimed: aimedTargets });
  const { derived, formula, targets: tSeries, now } = kind;
  const pSeries = projections[metric.id] ?? [];
  const { bdPeriods, bdPeriod, bdRows, bdSum, bdTotal, bdAdds } = breakdownShown(bdByPeriod, sp.bp, all);
  // Tables on this page read like the chart: oldest on top, newest at the bottom. Which were pasted shows in History (spec 0026).
  const obs = (await getLastValues(metric.id, 12)).reverse(), pasted = new Set(await pastedValueIds(actor, metric.id, obs.map((o) => o.id)));
  // Feeds are Submitters but nobody's colleague: the names of only those this page shows, as its Submitters or as
  // the senders of its values, so both say where a value came from.
  const feeds = await feedNames(actor, [...tokens.map((t) => t.submitter_id), ...obs.map((o) => o.submitter_id ?? "")]);
  for (const [id, name] of Object.entries(feeds)) peopleById[id] ??= { id, name, role: "Feed", color: "#64748b", email: "", slack_handle: "" };
  const isOwner = metric.owner_id === viewer;
  // Its owner and its Editors change targets, description and Sources; deleting and sharing stay the owner's.
  const canEdit = isOwner || (await canEditMetric(actor, metric.id));
  // Where each submitter's next Prompt goes and why (owner and Editors see everyone's, others only their own).
  const [promptWays, stops] = await Promise.all([nextPromptWays(actor, metric.id), askingStops(actor, metric.id)]);
  // A Derived Metric's formula by its inputs' names, only for someone who sees every one of them.
  // Says nothing of the inputs but that their periods differ: it may be read by someone who cannot see them.
  const derivedProblem = inputsProblem(metric, named);
  // The first requests as the Outbox recorded them (owner and Editors); the entry Tags it lacks are recomputed, never read from the address.
  // Other Names go to the browser only for the Edit details form of someone who may change them.
  const otherNames = canEdit && tab === "settings" ? (await otherNamesOfMetrics(actor, [metric.id])).get(metric.id) ?? [] : [];
  const createdNote = await createdNoteFor(sp.created, canEdit, actor, metric.id);
  const tagsLeftOff = sp.created && canEdit ? await tagsLeftOffEntry(actor, metric.id) : [];

  // Value Notes as the core gives them to this person (spec 0064).
  const notes = await metricNotes(actor, metric, { history: tab === "history", rows: obs, points: all });

  // The links that switch one card of the Overview keep what the other cards show.
  const kept: Record<string, string> = { ...(sp.range === "all" ? { range: "all" } : {}), ...(sp.full ? { full: "1" } : {}), ...(sp.bp ? { bp: sp.bp } : {}) };
  const view = (change: Record<string, string | null>) => at(Object.fromEntries(Object.entries({ ...kept, ...change }).filter((e): e is [string, string] => e[1] !== null)));
  const chart = chartRange(all, metric.period, sp.range === "all");
  // Attainment of the latest value, worked out as the Comparisons do (GLOSSARY: Attainment).
  const judged = summary(metric, resolve, tSeries, { keys: [], yearStart, attainmentMethod });
  const attainment = kind.addedUp && !now.fromSeries ? null : attainmentShown(judged.attainment) ? `Attainment ${attainmentText(judged.attainment, numberStyle, 1)}` : judged.gap !== null ? gapText(metric, judged.gap, numberStyle) : null;
  const judgedBy = { ...shown, target_min: now.min, target_max: now.max };
  const mark = (period: string, short?: boolean) => (soFar.includes(period) ? <SoFarMark /> : <NotApprovedMark short={short} />);
  // Only Actions this person may read (`readableActions`).
  const open = actions.filter((a) => a.status === "open").sort((a, b) => b.period_start.localeCompare(a.period_start));
  const hasAside = tab === "overview" && (open.length > 0 || kind.breakdown || (!derivedProblem && all.length > 0));
  const aside = hasAside ? {
    asideLabel: "About this metric",
    aside: (
      <>
        {open.length > 0 && (
          <PageCard title="Open questions and tasks" cardClassName="bg-ring/8">
            <ul className="flex flex-col divide-y divide-border">
              {open.slice(0, 3).map((a) => (
                <li key={a.id}>
                  <Link href={`/actions/${a.id}`} className="flex min-h-11 flex-col justify-center py-1.5 text-sm no-underline hover:underline">
                    <span className="font-medium">{approvalQuestionForWeb(a.question)}</span>
                    <span className="text-xs text-muted-foreground">{periodLabel(a.period_start, metric.period, yearStart, true)}{a.breakdown_label ? `, on ${a.breakdown_label}` : ""} · Assigned to {peopleById[a.assignee_id]?.name ?? "someone"}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <CardMore href="?tab=history">All questions and tasks</CardMore>
          </PageCard>
        )}
        {kind.breakdown && (
          <PageCard title="Breakdown" action={bdPeriods.length > 0 && <SegmentLinks label="Breakdown period" items={bdPeriods.slice(-6).map((p) => ({ label: periodLabel(p, metric.period, yearStart, true), href: view({ bp: p }), on: p === bdPeriod }))} />}>
            {bdRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">No breakdown yet. Add rows with the next value on the form, or send one line per row, such as <code className="fig">Germany {formatNumber(61200, 0, numberStyle)}</code>.</p>
            ) : (
              <BreakdownBars rows={bdRows.map((r) => ({ label: r.label, value: r.value, words: formatValue(metric, r.value, numberStyle), share: bdAdds ? formatPercent((r.value / bdSum) * 100, numberStyle) : null }))} />
            )}
            {bdRows.length > 0 && bdTotal !== null && !bdAdds && (
              <p className="mt-3 text-xs text-muted-foreground">
                These rows don’t add up to the total ({formatValue(metric, bdTotal, numberStyle)}); the total stays the metric’s value{metric.format === "percent" ? ", as rates don’t add up" : ""}.
              </p>
            )}
          </PageCard>
        )}
        {!derivedProblem && all.length > 0 && (
          <PageCard title="Latest values">
            {/* Reads like the chart: oldest on top, newest at the bottom. */}
            <ul className="flex flex-col divide-y divide-border text-sm">
              {all.slice(-5).map((p) => (
                <li key={p.period} className="flex items-center justify-between gap-3 py-1.5 max-md:py-0">
                  <span className="flex flex-wrap items-center gap-2"><Link href={periodRecordUrl(metric.slug, p.period)} className="hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center">{periodLabel(p.period, metric.period, yearStart)}</Link>{pending.includes(p.period) && mark(p.period, true)}</span>
                  <span className="fig">{formatValue(metric, p.value, numberStyle)}</span>
                </li>
              ))}
            </ul>
            <CardMore href="?tab=history">All history</CardMore>
          </PageCard>
        )}
      </>
    ),
  } : {};

  const header = {
    title: (
      <span className="flex flex-wrap items-center gap-2">
        {metric.name}
        {metric.formula && <Badge variant="secondary"><Sigma /> {kind.badge}</Badge>}
      </span>
    ),
    sub: metric.description,
    besideTitle: !isOwner && !canEdit,
    // Record a value is the one main button, for someone who submits the Metric; Edit is for who may change it; Share is the owner's; the rest is in the ⋯ menu.
    actions: (
      <MetricToolbar
        id={metric.id} people={people} metric={{ id: metric.id, name: metric.name, slug: metric.slug, description: metric.description, calculationNote: metric.calculation_note, unit: metric.unit, period: metric.period }} mcp={mcpAddress()} record={record} askable={askable} canEdit={canEdit}
        share={isOwner ? { name: metric.name, ownerId: metric.owner_id, shares, groups, canInvite: can(actor, "manage-members"), warning: kind.shareWarning } : null} alert={alertMe ? { mine: alertMe.mine, choices: alertMe.choices, webhooks: alertMe.webhooks } : null}
        canDuplicate={can(actor, "create") && !metric.formula} canPaste={mayPaste(metric, tokens, actor.personId)} canCreateDashboard={can(actor, "create")} dashboards={dashboards.filter((d) => d.role !== "viewer").map((d) => ({ id: d.id, name: d.name }))}
        archive={{ allowed: archivable && (!demo || demoChanges), archived: Boolean(metric.archived_at), totals: kind.asked }} canDelete={isOwner && !demo}
      />
    ),
    phoneAction: record ? <RecordValue offer={record} wide /> : undefined,
    above: (
      <>
        <ArchivedNote archivedAt={metric.archived_at ?? null} /><MetricTagChips actor={actor} metricId={metric.id} />
        <StopNotes stops={stops} viewer={viewer} /><UndoNotes offers={undo} />
        {/* The Description tab shows it in full, so the disclosure stands on the other tabs. */}
        {tab !== "settings" && <CalculationDisclosure note={metric.calculation_note} derived={derived} formula={formula} className="mb-3" />}
        <MetricTabs tabs={TABS.map((t) => ({ ...t, href: t.id === "overview" ? "?" : `?tab=${t.id}` }))} active={tab} />
      </>
    ),
  };

  return (
    <>
      {sp.created && <CreatedNote derived={Boolean(metric.formula)} total={Boolean(metric.total)} note={createdNote} demo={demo} tagsLeftOut={tagsLeftOff} />}
      <DetailPage {...header} {...aside}>

      {tab === "overview" && (
        <>
          <Figures label="The latest numbers">
            <Figure label={last ? `Latest, ${periodLabel(last.period, metric.period, yearStart)}` : "Latest"}
              note={last && (kind.unapproved.includes(last.period) || targetStatus(judgedBy, last.value)) ? <>{kind.unapproved.includes(last.period) && mark(last.period)}<TargetChip numberStyle={numberStyle} metric={judgedBy} value={last.value} /></> : undefined}>
              {last ? formatValue(metric, last.value, numberStyle) : "–"}
            </Figure>
            <Figure label={prev ? `Change vs. ${periodLabel(prev.period, metric.period, yearStart)}` : "Change vs. previous period"} note={prev && <span className="fig">{last.value > prev.value ? "+" : ""}{formatValue(metric, last.value - prev.value, numberStyle)}</span>}>
              <Change numberStyle={numberStyle} pct={change} size="size-6" />
            </Figure>
            <Figure label={`Target, ${POLARITY_LABEL[metric.polarity].toLowerCase()}`} note={<>
              {attainment && <span title={attainmentMethodNote(judged.method)} className={cn("fig font-medium", judged.onTarget !== null && (judged.onTarget ? "text-good" : "text-destructive"))}>{attainment}</span>}
              <span>{targetNote(metric, now.fromSeries ? now.period : undefined, tSeries.length > 0, yearStart, numberStyle)}</span>
            </>}>
              {kind.addedUp && !now.fromSeries ? "–" : now.words}
            </Figure>
          </Figures>
          <LatestNote notes={notes} yearStart={yearStart} metric={shown} numberStyle={numberStyle} />
          {derivedProblem || points.length === 0 ? (
            <NoValues metric={metric} problem={derivedProblem} seen={seenMetrics} aimed={aimedTargets} offer={record} />
          ) : (
            <MetricWorkspace numberStyle={numberStyle} metric={shown} points={chart.points} title={chart.title} range={chart.recent && <SegmentLinks label="Chart range" items={[{ label: chart.recent, href: view({ range: null }), on: sp.range !== "all" }, { label: "All", href: view({ range: "all" }), on: sp.range === "all" }]} />} forecast={fcBand} forecastNote={!fc && points.length > 0 ? (forecastTooWide(points) ? NO_FORECAST_WIDE : `Forecast once there are ${FORECAST_MIN_POINTS} ${metric.period}s of values`) : null} markers={markers} people={people} viewer={viewer} yearStart={yearStart} />
          )}
          {kind.total && <TotalPanel metric={shown} data={kind.total} values={all} yearStart={yearStart} numberStyle={numberStyle} periods={periodChoices(metric.period, yearStart, today)} />}
          <PageCard title="Comparisons" action={<SegmentLinks label="Comparison mode" items={[{ label: "To date", href: view({ full: null }), on: !sp.full }, { label: "Full periods", href: view({ full: "1" }), on: Boolean(sp.full) }]} />}>
            {/* Worked out on the server (it takes a function), from the formula as it is. */}
            <CompareTable numberStyle={numberStyle} attainmentMethod={attainmentMethod} metric={metric} resolve={resolve} targets={tSeries} full={Boolean(sp.full)} yearStart={yearStart} figures={false} />
          </PageCard>
        </>
      )}

      {tab === "analysis" && (
        <AnalysisTab metric={shown} ready={ready} points={points} forecast={fcBand} numberStyle={numberStyle} yearStart={yearStart} correlations={correlations} partner={partner} notCombined={notCombined} byValue={byValue} at={at} keepBasis={keepBasis} />
      )}

      {tab === "targets" && (
        <PageCard title="Targets and projections" className="max-w-2xl">
          <TargetsExplained metric={shown} style={numberStyle} />
          {!kind.ownTargets ? <NoOwnTargets addedUp={kind.addedUp} /> : (
            <TargetsEditor metric={shown} targets={tSeries} projections={pSeries} canEdit={canEdit} yearStart={yearStart} today={today} numberStyle={numberStyle} />
          )}
          {!canEdit && kind.ownTargets && <p className="mt-3 text-xs text-muted-foreground">Only {peopleById[metric.owner_id]?.name ?? "the owner"} and people it is shared with as Editor change them.</p>}
        </PageCard>
      )}

      {tab === "history" && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <CalculatedValues notes={notes} metric={shown} numberStyle={numberStyle} yearStart={yearStart} />
          {!metric.formula && (
            // Paste history is offered to whoever submits for the Metric on the web form; the core checks again when they paste.
            <PageCard title="Latest values" className={noteSpan(notes)} action={<HistoryLinks slug={metric.slug} download={!demo} paste={mayPaste(metric, tokens, actor.personId)} />}>
              {obs.length === 0 ? <p className="text-sm text-muted-foreground">No values yet.</p> : (
                <Table>
                  <TableHeader>
                    <TableRow><TableHead>Period</TableHead><TableHead className="text-right">Value</TableHead><TableHead>From</TableHead><TableHead>Submitted by</TableHead><NoteHead notes={notes} /></TableRow>
                  </TableHeader>
                  <TableBody>
                    {obs.map((o) => (
                      <RowWithNote key={o.id} notes={notes} row={o} metric={shown} numberStyle={numberStyle}>
                        <TableCell><Link href={periodRecordUrl(metric.slug, o.period_start)} className="hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center">{periodLabel(o.period_start, metric.period, yearStart)}</Link>{pending.includes(o.period_start) && <> {soFar.includes(o.period_start) ? <SoFarMark /> : <NotApprovedMark short />}</>}</TableCell>
                        <TableCell className="text-right">
                          <span className="fig">{formatValue(metric, o.value, numberStyle)}</span>
                          {o.original_value !== null && <span className="block text-xs text-muted-foreground"><span className="line-through">{formatValue(metric, o.original_value, numberStyle)}</span> corrected</span>}
                          <ValueMarks pastedBy={pasted.has(o.id) ? (peopleById[o.submitter_id ?? ""]?.name ?? "someone") : null} imported={Boolean(o.imported)} />
                        </TableCell>
                        <TableCell className="text-muted-foreground">{SOURCE_LABEL[o.source as keyof typeof SOURCE_LABEL] ?? o.source}{o.access_key_id && keyNames[o.access_key_id] ? ` · ${keyNames[o.access_key_id]}` : null}</TableCell>
                        <TableCell>{actor.role !== "guest" && !o.submitter_id && o.submitted_by_name ? <span>{o.submitted_by_name} <span className="text-muted-foreground">(imported)</span></span> : <Person p={o.submitter_id ? peopleById[o.submitter_id] : undefined} />}<EnteredBy by={o.entered_by && actor.role !== "guest" ? (peopleById[o.entered_by]?.name ?? "Someone") : null} importedName={o.entered_by_name} guest={actor.role === "guest"} /></TableCell>
                      </RowWithNote>
                    ))}
                  </TableBody>
                </Table>
              )}
            </PageCard>
          )}
          <PageCard title={<span className="flex items-center gap-2"><MessageSquare aria-hidden className="size-4" /> Questions and tasks</span>}>
            {actions.length === 0 ? <p className="text-sm text-muted-foreground">None yet. Click a point on the chart in Overview to ask about it.</p> : (
              <ul className="divide-y">
                {[...actions].sort((a, b) => a.period_start.localeCompare(b.period_start)).map((a) => (
                  <li key={a.id}>
                    <Link href={`/actions/${a.id}`} className="flex items-center gap-3 py-2.5 text-sm hover:bg-muted/40">
                      <StatusDot status={a.status} />
                      <span className="flex-1">{approvalQuestionForWeb(a.question)}{a.breakdown_label && <span className="ml-1.5 text-xs text-muted-foreground">on {a.breakdown_label}</span>}</span>
                      <span className="text-xs text-muted-foreground">{periodLabel(a.period_start, metric.period, yearStart, true)}</span>
                      <Person p={peopleById[a.assignee_id]} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </PageCard>
        </div>
      )}

      {tab === "settings" && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <PageCard title="Description" action={canEdit && <EditDetails metric={shown} otherNames={otherNames} money={moneyUnit(profile.currency)} numberStyle={numberStyle} attainmentMethod={attainmentMethod} fixed={obs.length > 0 ? "values" : tSeries.length + pSeries.length > 0 ? "series" : null} />}>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
              <Row k="Owner"><span className="flex flex-wrap items-center gap-2"><Person p={peopleById[metric.owner_id]} />{!demo && <HandOver metricId={metric.id} name={metric.name} choices={await handOverChoices(actor, metric.id)} />}</span></Row>
              <Row k="Tags"><MetricTagsRow actor={actor} metricId={metric.id} /></Row>
              <div className="col-span-2">
                <dt className="text-muted-foreground">{CALCULATION_NOTE_LABEL}</dt>
                <dd className="mt-1">
                  {metric.calculation_note || derived
                    ? <CalculationWords note={metric.calculation_note} derived={derived} formula={formula} />
                    : <span className="text-muted-foreground">Not written down yet.{canEdit ? " Add it with Edit details." : ""}</span>}
                </dd>
              </div>
              <Row k="Period">{PERIOD_LABEL[metric.period]}</Row>
              <Row k="Format">{metric.format}{metric.unit && metric.format === "number" ? ` (${metric.unit})` : ""}, {metric.decimals} decimals</Row>
              <Row k="Which way is good">{POLARITY_LABEL[metric.polarity]}</Row>
              <Row k="Target">{now.words}{now.fromSeries ? ` for ${periodLabel(now.period, metric.period, yearStart)}` : ""}</Row>
              <Row k="Attainment">{ATTAINMENT_METHOD_LABEL[methodFor(metric, attainmentMethod)]}{metric.attainment_method ? "" : ", as the workspace"}</Row>
              {!metric.formula && (
                <>
                  <Row k="Values arrive by">{canEdit ? <SourcesEditor metricId={metric.id} sources={metric.sources} offerTeams={teamsPreview()} /> : metric.sources.filter((s) => s !== "teams" || teamsPreview()).map((s) => SOURCE_LABEL[s]).join(", ") || "None"}<p className="mt-1 text-xs text-muted-foreground">The ways an answer is accepted. A request for a value goes only by a way ticked here; which of them is each person’s choice under <Link href="/connectors/who-gets-what" className="underline">Who gets what, where</Link>.</p></Row>
                  <Row k="A second value">{RULE_LABEL[metric.submission_rule]}</Row>
                  <Row k={ASK_NOTE_SETTING}>{ASK_NOTE_LABEL[metric.ask_note ?? ASK_NOTE_DEFAULT]}</Row>
                </>
              )}
            </dl>
          </PageCard>
          {!metric.formula && <RetentionBox metric={metric} demo={demo} suggest={sp.suggest} />}
          {!metric.formula && <MetricWorkflow metric={metric} yearStart={yearStart} workflowId={workflowId} workflows={workflows as Workflow[]} period={wfPeriod} state={(wfState as PeriodState | null) ?? null} tokens={tokens.filter((t) => !t.stands_in_for && !t.feed).map((t) => ({ submitter_id: t.submitter_id, stand_in_id: t.stand_in_id }))} people={people} isOwner={isOwner} fillIn={fillIn} guestStandIn={guestStandIn} numberStyle={numberStyle} />}
          {!metric.formula && <WhoSubmits actor={actor} metric={metric} tokens={tokens} people={peopleById} promptWays={promptWays} stopped={stops.people} canEdit={canEdit} demo={demo} workflow={workflowId !== null} feeds={choices} />}
        </div>
      )}
      </DetailPage>
    </>
  );
}

/** A Breakdown's rows (GLOSSARY: Breakdown), largest first, each with a bar against the largest. The page writes the words. */
function BreakdownBars({ rows }: { rows: { label: string; value: number; words: string; share: string | null }[] }) {
  const largest = Math.max(...rows.map((r) => Math.abs(r.value)));
  return (
    <ul className="flex flex-col gap-2.5 text-sm">
      {rows.map((r) => {
        const code = countryCode(r.label);
        return (
          <li key={r.label}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2 [overflow-wrap:anywhere]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {code && <img src={`/flags/${code}.svg`} alt="" className="h-3 w-4 shrink-0 rounded-[2px] object-cover" />}
                {r.label}
              </span>
              <span className="fig text-right whitespace-nowrap">{r.words}{r.share && <span className="text-muted-foreground"> · {r.share}</span>}</span>
            </div>
            {largest > 0 && <div aria-hidden className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-chart-1" style={{ width: `${(Math.abs(r.value) / largest) * 100}%` }} /></div>}
          </li>
        );
      })}
    </ul>
  );
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{k}</dt>
      <dd>{children}</dd>
    </>
  );
}

/** The basis choice of a page's Correlation and the parameter that keeps it in a link. */
function basisOf(byValue: boolean): ["values" | "auto", Record<string, string>] {
  return byValue ? ["values", { basis: "values" }] : ["auto", {}];
}

/** The links above a Metric's latest values: the download of this Metric's values (spec 0056: the file holds only what
 * this person sees, and the demo does not offer it) and, for who may paste, "Paste history". */
function HistoryLinks({ slug, download, paste }: { slug: string; download: boolean; paste: boolean }) {
  const q = `?${new URLSearchParams({ metric: slug })}`;
  const link = "inline-flex items-center max-md:min-h-11 pointer-coarse:min-h-11";
  // A plain link without `download`: the server names the file, and a refusal is read as a sentence, not saved as one.
  return (
    <span className="flex flex-wrap gap-x-4 text-sm">
      {download && <a href={`/metric-values${q}`} className={link}>Download values</a>}
      {paste && <Link href={`/paste-values${q}`} className={link}>Paste history</Link>}
    </span>
  );
}

/** Whether the person may paste or upload values for the Metric: it takes the web form, is not computed, and they submit it. The core checks again when they paste. */
function mayPaste(metric: { formula?: unknown; sources: string[] }, tokens: { submitter_id: string }[], personId: string): boolean {
  return !metric.formula && metric.sources.includes("web_form") && tokens.some((t) => t.submitter_id === personId);
}
