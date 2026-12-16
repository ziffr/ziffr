// A Metric's page (GLOSSARY: Metric, Comparison, Target Series, Observation, Action, Workflow): its numbers first,
// then one tab each for analyses, targets, history and how values arrive, instead of one long scroll.
import { BackLink } from "@/components/back-link";
import { AllowedRangeGroup, rangeFacts } from "./allowed-range-block";
import { tagsLeftOffEntry } from "@ziffr/core/pack-tags";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Lock, Sigma } from "lucide-react";
import { getAllSeries, getAttainmentMethod, getLastValues, getMetricSeries, getNumberStyle, getProfiles, getSeriesValues, getToday, getYearStart } from "@/lib/data";
import { ATTAINMENT_METHOD_LABEL, methodFor } from "@ziffr/core/attainment-method";
import { ComparisonsCard } from "./comparisons-card";
import { resolverFrom } from "@ziffr/core/compare";
import { whoCanBeAsked } from "@ziffr/core/questions";
import { inputsProblem, withoutUnseenInputs } from "@ziffr/core/formula";
import { CALCULATION_NOTE_LABEL } from "@ziffr/core/calculation-note";
import { CalculationDisclosure, CalculationWords } from "@/components/calculation-note";
import { TargetsEditor } from "./series-form";
import { MetricTabs } from "./metric-tabs";
import { LatestNote, metricNotes } from "./metric-notes";
import { HistoryTab } from "./history-tab";
import { ArchivedNote } from "./archived-note";
import { StoppedCalculation } from "./stopped-calculation";
import { UsesOffered } from "./uses-offered";
import { calculationStopWords } from "@ziffr/core/calculated-stop";
import { HideFromListsRow } from "./hide-from-lists-row";
import { SettingsDanger } from "./settings-danger";
import { RetentionBox } from "./retention-box";
import { ValuesFlow } from "./values-flow";
import { canArchiveMetric } from "@ziffr/core/archived-metrics";
import { NoOwnTargets, NoValues, TargetsExplained, aboutKind } from "./about-total";
import { periodChoices } from "../period-choices";
import { TotalPanel } from "./total-panel";
import { handOverChoices } from "@ziffr/core/metric-owner";
import { HandOver } from "./hand-over";
import { OffersSection } from "./offers-section";
import { showOfferAnonymousSwitch } from "@ziffr/ee-peer-standing";
import { offersAreOn } from "@ziffr/core/accepts-offers";
import { listOfferTargets, listOffersOfMetric } from "@ziffr/core/offers";
import { canEditMetric } from "@ziffr/core/metrics";
import { readingOnce } from "@ziffr/core/sharing";
import { otherNamesOfMetrics } from "@ziffr/core/submitted-names";
import { firstAsksFor } from "@ziffr/core/first-asks";
import { MetricSetupCard } from "@/components/metric-setup-card";
import { WhoSubmits } from "./who-submits";
import { StopNotes } from "./stop-notes";
import { SourcesEditor } from "./sources-editor";
import { whatsAppPreviewOn } from "@ziffr/core/whatsapp-connection";
import { EditDetails } from "./edit-details";
import { MetricTagChips, MetricTagsRow } from "./metric-tags";
import { currentActor, viewerId } from "@/lib/viewer";
import { metricExtras } from "@ziffr/core/page-data";
import { can } from "@ziffr/core/actor";
import { feedChoices, feedNames } from "@ziffr/core/feeds";
import { mcpAddress } from "@/lib/remote-mcp";
import { POLARITY_LABEL, RULE_LABEL, SOURCE_LABEL } from "@ziffr/core/format";
import { ASK_NOTE_DEFAULT, ASK_NOTE_LABEL, ASK_NOTE_SETTING } from "@ziffr/core/ask-note";
import { FORECAST_MIN_POINTS } from "@ziffr/core/forecast";
import { bestForecast, forecastTooWide, NO_FORECAST_WIDE, withTakeawayBand } from "@ziffr/core/methods/forecast-choice";
import { SEASON_LENGTH } from "@ziffr/core/suitability";
import { rankCorrelations } from "@ziffr/core/correlation";
import { AnalysisTab } from "./analysis-tab";
import { readyFor } from "@ziffr/core/analysis-picker";
import { DetailPage, PageCard } from "@/components/page-templates";
import { SegmentLinks } from "@/components/segment-links";
import { Card, CardContent } from "@/components/ui/card";
import { chartRange } from "./chart-range";
import { LatestFigures } from "./latest-figures";
import { OpenQuestions, OverviewAside } from "./overview-aside";
import { BreakdownAside } from "./breakdown-aside";
import { RecordValue } from "./record-value";
import { Person } from "@/components/avatar";
import { Badge } from "@/components/ui/badge";
import { MetricWorkspace } from "./workspace";
import { MetricToolbar } from "./metric-toolbar";
import { recordingOffer } from "@ziffr/core/record-own-value";
import { undoOfferList } from "@ziffr/core/undo-offer";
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
import { PERIOD_LABEL, periodLabel } from "@ziffr/core/periods";
import { moneyUnit } from "@ziffr/core/units";
import { workspaceProfile } from "@ziffr/core/workspace-settings";
import { NotApprovedMark, SoFarMark } from "@/views/approval-mark";
import { countView } from "@/lib/count-view";
import { teamsOffered } from "@ziffr/core/teams-api";
import { PhoneAwareLink } from "@/components/phone-menu";
import { BETTER_WHEN, Row, SettingsGroup } from "./settings-rows";

// What the forecast and the analyses of a daily Metric work from.
const DAILY_WINDOW = 90;
const TABS = [
  { id: "overview", label: "Overview" },
  { id: "analysis", label: "Analysis" },
  { id: "targets", label: "Targets" },
  { id: "history", label: "History" },
  { id: "settings", label: "Settings" },
] as const;
type Tab = (typeof TABS)[number]["id"];

/** One metric: its latest value, chart and comparisons, and tabs for analyses, targets, history and settings. */
/** The sentence under a just-created Metric: only for its owner and Editors, and only right after creating it. */
const createdNoteFor = (created: string | undefined, canEdit: boolean, actor: Parameters<typeof firstAsksFor>[0], id: number) => (created && canEdit ? firstAsksFor(actor, id) : Promise.resolve(null));

/** The sentence over a just-created Metric: a Derived Metric needs no values, so it says so instead of "no values yet". */
function CreatedNote({ derived, total, note, demo, tagsLeftOut }: { derived: boolean; total: boolean; note: string | null; demo: boolean; tagsLeftOut: string[] }) {
  return (
    <Card className="mb-3"><CardContent>
      <span className="font-medium">Metric created.</span>{" "}
      {total ? "It adds up other Metrics, so nobody is asked for it: a period has a sum once every one counted in it has a value." : derived ? "It is calculated from other Metrics, so nobody is asked for it: it has a value in each period its inputs do." : <>It has no values yet. {note}</>}
      {demo && !derived && <>{" "}<PhoneAwareLink plain href="/connectors/coming-in/replies" className="font-medium underline">Go to Replies</PhoneAwareLink> to answer it.</>}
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

export default async function MetricPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ vs?: string; created?: string; bp?: string; full?: string; tab?: string; suggest?: string; basis?: string; range?: string; back?: string | string[] }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const tab: Tab = TABS.some((t) => t.id === sp.tab) ? (sp.tab as Tab) : "overview";
  // Links inside a tab keep the tab; everything else about the page is in its own parameter.
  const at = (extra: Record<string, string> = {}) => `?${new URLSearchParams({ ...(tab === "overview" ? {} : { tab }), ...extra })}`;
    // The acting person is read with the rest: it only names who asks, and every read below still checks what they may see.
  // Only the Analysis tab sets this Metric against the others; every other tab reads this one's values and inputs only.
  const [{ metrics, series, targets: aimedTargets, condensed }, people, viewer, demo, yearStart, numberStyle, attainmentMethod, today, actor] = await Promise.all([tab === "analysis" ? getAllSeries() : getMetricSeries(slug), getProfiles(), viewerId(), isDemo(), getYearStart(), getNumberStyle(), getAttainmentMethod(), getToday(), currentActor()]);
  // Where visitors may change the demo (spec 0051) a Metric is archived and brought back there too; the core refuses the seed's own.
  const demoChangesP = demo ? visitorsMayChangeDemo() : Promise.resolve(false);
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
  // Only the Analysis tab shows them, so only it pays for them.
  const { ranked, leftOut } = tab === "analysis" ? rankCorrelations(metric, seenMetrics, resolve, { yearStart, basis: basisChoice }) : ({ ranked: [], leftOut: [] } as unknown as ReturnType<typeof rankCorrelations>);
  const notCombined = [...new Set(leftOut.filter((l) => l.why === "not-combined" || l.why === "too-much").map((l) => l.reason))];
  const correlations = ranked.map((c) => ({ ...c, metric: sent.get(c.metric.id)! }));
  const partner = correlations.find((c) => c.metric.slug === sp.vs) ?? correlations[0];
  // The analyses ready for this Metric are worked out only for its Analysis tab.

  if (!visible.has(metric.id)) return <NotShared metric={{ id: metric.id, name: metric.name }} owner={peopleById[metric.owner_id]} />;
  // The Question form offers only people who can see this Metric: asking anyone else is refused by the core, so the list never invites it.
  const askableIds = new Set(await whoCanBeAsked(actor, metric.id, people.filter((p) => p.id !== viewer && !p.contact).map((p) => p.id)));
  // These reads do not depend on each other: they start together, and are awaited where the page needs them.
  const teams = await teamsOffered(actor.workspaceId);
  const readyP = tab === "analysis" ? readyFor(actor, metric.id) : Promise.resolve([] as Awaited<ReturnType<typeof readyFor>>);
  const seriesValuesP = getSeriesValues([metric.id]);
  const canEditP = metric.owner_id === viewer ? Promise.resolve(true) : canEditMetric(actor, metric.id);
  const createdNoteP = canEditP.then((ok) => createdNoteFor(sp.created, ok, actor, metric.id));
  const tagsLeftOffP = sp.created ? canEditP.then((ok) => (ok ? tagsLeftOffEntry(actor, metric.id) : [])) : Promise.resolve([] as Awaited<ReturnType<typeof tagsLeftOffEntry>>);
  const otherNamesP = tab === "settings" ? otherNamesOfMetrics(actor, [metric.id]).then((m) => m.get(metric.id) ?? []) : Promise.resolve([] as string[]);
  // Only a Metric this person sees is counted (the refusal above returns first); a number, never a person.
  void countView(actor, { kind: "metric", id: metric.id });
  // The reads below each check that this person sees the Metric; the answer is worked out once for all of them.
  const once = readingOnce();
  // Only Description shows the Feeds, the currency and what is asked next.
  const [actions, extras, dashboards, shares, groups, choices, askable, profile, archivable, record, alertMe, guestStandIn, undo, promptWays, stops, demoChanges] = await once(() => Promise.all([
    readableActions(viewer, { metricId: metric.id }),
    metricExtras(actor, metric.id, metric.period),
    visibleDashboards(viewer),
    getRawShares(),
    getGroups(),
    tab === "settings" ? feedChoices(actor) : Promise.resolve([] as { id: string; name: string }[]),
    // Ask me now is for the owner who also submits it (spec 0021).
    canAskNow(actor, metric.id),
    // Its currency is the unit Edit details proposes when the Metric becomes a money one (spec 0022).
    tab === "settings" ? workspaceProfile(actor) : Promise.resolve(null),
    // Owners, Admins and its owner archive it and bring it back (GLOSSARY: Archived Metric).
    canArchiveMetric(actor, metric.id),
    // Record a value is for someone who submits the Metric; the offer is null for everyone else (ticket #521).
    recordingOffer(actor, metric.id),
    alertMeData({ id: metric.id, name: metric.name }, demo),
    // Independent of the rest, so they start with it instead of in a second round.
    tab === "settings" ? guestStandIns(actor, metric.id) : Promise.resolve({} as Record<string, string>),
    undoOfferList(actor, metric.id),
    tab === "settings" ? nextPromptWays(actor, metric.id) : Promise.resolve({}),
    askingStops(actor, metric.id),
    demoChangesP,
  ]));
  const { tokens, workflows, workflowId, state: wfState, period: wfPeriod, pending, soFar = [] } = extras; 
  const fillIn = metric.formula || tab !== "settings" ? null : await once(() => fillInOffer(actor, metric.id, wfPeriod));
  const markers = [...new Set(actions.map((a) => a.period_start))];
  // Breakdown (GLOSSARY: Breakdown): any uploaded period, the latest by default.
  // Its rows are read in the Overview's own Suspense (BreakdownAside), after the headline.
  const { targets, projections } = await seriesValuesP;
  const kind = await aboutKind(actor, metric, { archivable, yearStart, seen: seenMetrics, pending, latest: last?.period, own: targets, aimed: aimedTargets });
  const { derived, formula, targets: tSeries, now } = kind;
  const pSeries = projections[metric.id] ?? [];
  // Tables on this page read like the chart: oldest on top, newest at the bottom. Which were pasted shows in History (spec 0026),
  // which reads its own rows (HistoryTab); only Description asks here whether any exist.
  const rowsShown = tab === "settings";
  const obs = rowsShown ? (await getLastValues(metric.id, 12)).reverse() : [];
  // Feeds are Submitters but nobody's colleague: the names of only those this page shows, as its Submitters or as
  // the senders of its values, so both say where a value came from.
  const feeds = tab === "history" ? {} : await feedNames(actor, [...tokens.map((t) => t.submitter_id), ...obs.map((o) => o.submitter_id ?? "")]);
  for (const [id, name] of Object.entries(feeds)) peopleById[id] ??= { id, name, role: "Feed", color: "var(--muted-foreground)", email: "", slack_handle: "" };
  const isOwner = metric.owner_id === viewer;
  // Offers (spec 0088): read only for who may see them (the core returns nothing to anyone else), and only on the Settings tab.
  const offersOn = tab === "settings" && !demo ? await offersAreOn() : false;
  const offerList = tab === "settings" && !demo ? await listOffersOfMetric(actor, metric.id) : [];
  const offerTargets = offersOn ? await listOfferTargets(actor, metric.id) : [];
  // The anonymous-view switch of an Offer shows only with the Portfolio grant, or where one is already on (so it can be turned off).
  const anonymousSwitch = await showOfferAnonymousSwitch(actor, offerList);
  const showOffers = offerList.length > 0 || (offersOn && (isOwner || actor.role === "owner"));
  // Its owner and its Editors change targets, description and Sources; deleting and sharing stay the owner's.
  const canEdit = await canEditP;
  const range = await rangeFacts(metric, actor.workspaceId, actor.role, all, isOwner);
  // A calculation whose Offer ended (spec 0104 decision 2): read on its own, only for a Metric that reads offered numbers.
  const calculationStopWordsShown = metric.uses_offered_inputs && actor.role !== "guest" ? await calculationStopWords(actor.workspaceId, metric.id) : null;
  // Where each submitter's next Prompt goes and why (owner and Editors see everyone's, others only their own).
  // A Derived Metric's formula by its inputs' names, only for someone who sees every one of them.
  // Says nothing of the inputs but that their periods differ: it may be read by someone who cannot see them.
  const derivedProblem = inputsProblem(metric, named);
  // The first requests as the Outbox recorded them (owner and Editors); the entry Tags it lacks are recomputed, never read from the address.
  // Other Names are shared by everyone who sees the Metric (the core refuses one it hides), read only for the Settings tab: they show there, and fill the Edit details form of someone who may change them. Never on a View Link or in a Snapshot.
  const [ready, otherNames, createdNote, tagsLeftOff] = await Promise.all([readyP, otherNamesP, createdNoteP, tagsLeftOffP]);

  // Value Notes as the core gives them to this person (spec 0064); only the Overview shows the latest one, the History tab reads its own.
  const notes = tab === "overview" ? await metricNotes(actor, metric, { history: false, rows: obs, points: all }) : null;

  // The links that switch one card of the Overview keep what the other cards show.
  const kept: Record<string, string> = { ...(sp.range === "all" ? { range: "all" } : {}), ...(sp.full ? { full: "1" } : {}), ...(sp.bp ? { bp: sp.bp } : {}) };
  const view = (change: Record<string, string | null>) => at(Object.fromEntries(Object.entries({ ...kept, ...change }).filter((e): e is [string, string] => e[1] !== null)));
  const chart = chartRange(all, metric.period, sp.range === "all");
  const mark = (period: string, short?: boolean) => (soFar.includes(period) ? <SoFarMark /> : <NotApprovedMark short={short} />);
  // Only Actions this person may read (`readableActions`).
  const open = actions.filter((a) => a.status === "open").sort((a, b) => b.period_start.localeCompare(a.period_start));
  const hasAside = tab === "overview";
  const aside = hasAside ? {
    asideLabel: "About this metric",
    aside: (
      <OverviewAside metric={shown} open={open} people={peopleById} yearStart={yearStart} numberStyle={numberStyle}
        breakdown={kind.breakdown ? (
          <Suspense fallback={<div className="stock h-40 rounded-[var(--radius-card)]" aria-hidden />}>
            <BreakdownAside metric={shown} metricId={metric.id} bp={sp.bp} all={all} href={(bp) => view({ bp })} yearStart={yearStart} numberStyle={numberStyle} />
          </Suspense>
        ) : null}
        setup={<Suspense fallback={null}><MetricSetupCard actor={actor} metricId={metric.id} slug={metric.slug} justCreated={Boolean(sp.created && canEdit)} className="max-md:hidden" /></Suspense>}
        latest={!derivedProblem && all.length > 0 ? { values: all, pending, mark: (period) => mark(period, true) } : null} />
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
        <ArchivedNote archivedAt={metric.archived_at ?? null} />
        <UsesOffered actor={actor} demo={demo} metricId={metric.id} calculated={metric.uses_offered_inputs === true} />
        {calculationStopWordsShown && <StoppedCalculation metricId={metric.id} canResume={canEdit && !demo} words={calculationStopWordsShown} />}
        <MetricTagChips actor={actor} metricId={metric.id} />
        <StopNotes stops={stops} viewer={viewer} /><UndoNotes offers={undo.offers} more={undo.more} moreAtLeast={undo.moreAtLeast} />
        {/* The Description tab shows it in full, so the disclosure stands on the other tabs. */}
        {tab !== "settings" && <CalculationDisclosure note={metric.calculation_note} derived={derived} formula={formula} className="mb-3" />}
        <MetricTabs tabs={TABS.map((t) => ({ ...t, href: t.id === "overview" ? "?" : `?tab=${t.id}` }))} active={tab} />
      </>
    ),
  };

  return (
    <>
      <BackLink back={sp.back} />
      {sp.created && <CreatedNote derived={Boolean(metric.formula)} total={Boolean(metric.total)} note={createdNote} demo={demo} tagsLeftOut={tagsLeftOff} />}
      <DetailPage {...header} {...aside}>

      {tab === "overview" && (
        <>
          <LatestFigures metric={metric} shown={shown} values={all} kind={kind} resolve={resolve} mark={mark} yearStart={yearStart} numberStyle={numberStyle} attainmentMethod={attainmentMethod} />
          {notes && <LatestNote notes={notes} yearStart={yearStart} metric={shown} numberStyle={numberStyle} />}
          {derivedProblem || points.length === 0 ? (
            <NoValues metric={metric} teams={teams} problem={derivedProblem} seen={seenMetrics} aimed={aimedTargets} offer={record} />
          ) : (
            <MetricWorkspace numberStyle={numberStyle} metric={shown} points={chart.points} title={chart.title} range={chart.recent && <SegmentLinks label="Chart range" items={[{ label: chart.recent, href: view({ range: null }), on: sp.range !== "all" }, { label: "All", href: view({ range: "all" }), on: sp.range === "all" }]} />} forecast={fcBand} forecastNote={!fc && points.length > 0 ? (forecastTooWide(points) ? NO_FORECAST_WIDE : `Forecast once there are ${FORECAST_MIN_POINTS} ${metric.period}s of values`) : null} markers={markers} people={people.filter((p) => askableIds.has(p.id))} viewer={viewer} yearStart={yearStart} />
          )}
          {/* On a phone the card stands under the figures and the line; from 768 px it is in the aside. */}
          <Suspense fallback={null}><MetricSetupCard actor={actor} metricId={metric.id} slug={metric.slug} justCreated={Boolean(sp.created && canEdit)} className="md:hidden" /></Suspense>
          {/* On a phone the questions come before the comparisons; from 768 px they are in the aside. */}
          <OpenQuestions metric={shown} open={open} people={peopleById} yearStart={yearStart} className="md:hidden" />
          {kind.total && <TotalPanel metric={shown} data={kind.total} values={all} yearStart={yearStart} numberStyle={numberStyle} periods={periodChoices(metric.period, yearStart, today)} />}
          <Suspense fallback={<div className="stock h-48 rounded-[var(--radius-card)]" aria-hidden />}>
          {/* Its own component, so the headline and the chart are not held up by working the Comparisons out. */}
          <ComparisonsCard slug={slug} targets={tSeries} full={Boolean(sp.full)} toDateHref={view({ full: null })} fullHref={view({ full: "1" })} />
          </Suspense>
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
        <Suspense fallback={<div className="stock h-80 rounded-[var(--radius-card)]" aria-hidden />}>
          {/* Reads its own rows, so the rest of the page is already on screen while the table loads. */}
          <HistoryTab once={once} actor={actor} metric={shown} tokens={tokens} people={peopleById} actions={actions} points={all} pending={pending} soFar={soFar} yearStart={yearStart} numberStyle={numberStyle} demo={demo} paste={mayPaste(metric, tokens, actor.personId)} />
        </Suspense>
      )}

      {tab === "settings" && (
        <div className="flat-cards">
          <PageCard title="Details" action={canEdit && <EditDetails metric={shown} allowedRange={range.forEdit} otherNames={otherNames} money={moneyUnit(profile!.currency)} numberStyle={numberStyle} attainmentMethod={attainmentMethod} fixed={obs.length > 0 ? "values" : tSeries.length + pSeries.length > 0 ? "series" : null} />}>
            <div className="space-y-5 text-sm">
              <SettingsGroup title="About" first>
                <Row k="Owner"><span className="flex flex-wrap items-center gap-2"><Person p={peopleById[metric.owner_id]} />{!demo && <HandOver metricId={metric.id} name={metric.name} choices={await handOverChoices(actor, metric.id)} />}</span></Row>
                <Row k="Tags"><MetricTagsRow actor={actor} metricId={metric.id} /></Row>
                {/* A display setting for the Metric's owner and the Workspace Owners; the core decides again (spec 0119). */}
                <HideFromListsRow actor={actor} ownerId={metric.owner_id} metricId={metric.id} hidden={Boolean(metric.hidden_from_lists)} demo={demo} />
                {otherNames.length > 0 && <Row k="Other names">{otherNames.join(", ")}</Row>}
                <Row k={CALCULATION_NOTE_LABEL}>
                  {metric.calculation_note || derived
                    ? <CalculationWords note={metric.calculation_note} derived={derived} formula={formula} />
                    : <span className="text-muted-foreground">Not written down yet.{canEdit ? " Add it with Edit details." : ""}</span>}
                </Row>
              </SettingsGroup>
              <NumbersGroup metric={{ period: metric.period, format: metric.format, unit: metric.unit, decimals: metric.decimals, polarity: metric.polarity, attainment_method: metric.attainment_method }} now={now} yearStart={yearStart} attainmentMethod={attainmentMethod} />
              {!metric.formula && (
                <SettingsGroup title="Where values come from">
                  <Row k="Values arrive by" help={<>The ways an answer is accepted. A request for a value goes only by a way ticked here. Each person chooses which of these they use in their own settings. <PhoneAwareLink plain href="/connectors/who-gets-what" className="underline">Who gets what, where</PhoneAwareLink></>}>{canEdit ? <SourcesEditor metricId={metric.id} sources={metric.sources} offerTeams={teams} offerWhatsApp={whatsAppPreviewOn()} /> : metric.sources.filter((s) => (s !== "teams" || teams) && (s !== "whatsapp" || whatsAppPreviewOn())).map((s) => SOURCE_LABEL[s]).join(", ") || "None"}</Row>
                  <Row k="How a period's value is made">{RULE_LABEL[metric.submission_rule]}</Row>
                  <Row k={ASK_NOTE_SETTING}>{ASK_NOTE_LABEL[metric.ask_note ?? ASK_NOTE_DEFAULT]}</Row>
                </SettingsGroup>
              )}
              <AllowedRangeGroup facts={range} isOwner={isOwner} />
            </div>
          </PageCard>
          {showOffers && <OffersSection metricId={metric.id} metricName={metric.name} offers={offerList} targets={offerTargets} canMake={offersOn} canSwitch={offersOn && (isOwner || actor.role === "owner")} anonymousSwitch={anonymousSwitch} />}
          <ValuesFlow computed={Boolean(metric.formula)} tokens={tokens} people={peopleById} workflows={workflows as Workflow[]} workflowId={workflowId} metricName={metric.name} />
          {!metric.formula && <MetricWorkflow metric={metric} yearStart={yearStart} workflowId={workflowId} workflows={workflows as Workflow[]} period={wfPeriod} state={(wfState as PeriodState | null) ?? null} tokens={tokens.filter((t) => !t.stands_in_for && !t.feed).map((t) => ({ submitter_id: t.submitter_id, stand_in_id: t.stand_in_id }))} people={people} isOwner={isOwner} fillIn={fillIn} guestStandIn={guestStandIn} numberStyle={numberStyle} />}
          {!metric.formula && <WhoSubmits actor={actor} metric={metric} tokens={tokens} people={peopleById} promptWays={promptWays} stopped={stops.people} canEdit={canEdit} demo={demo} workflow={workflowId !== null} feeds={choices} />}
          {!metric.formula && <RetentionBox metric={metric} demo={demo} suggest={sp.suggest} />}
          <SettingsDanger metricId={metric.id} name={metric.name} archive={{ allowed: archivable && (!demo || demoChanges), archived: Boolean(metric.archived_at) }} canDelete={isOwner && !demo} />
        </div>
      )}
      </DetailPage>
    </>
  );
}

/** The "Numbers" block of the Settings card: period, format, direction, the target now and how progress to it is measured. */
// Takes only the fields it shows, never the whole Metric (its formula names inputs the viewer may not see).
function NumbersGroup({ metric, now, yearStart, attainmentMethod }: { metric: { period: keyof typeof PERIOD_LABEL; format: string; unit: string | null; decimals: number; polarity: keyof typeof POLARITY_LABEL; attainment_method?: unknown }; now: { words: string; fromSeries: boolean; period: string }; yearStart: Parameters<typeof periodLabel>[2]; attainmentMethod: Parameters<typeof methodFor>[1] }) {
  return (
    <SettingsGroup title="Numbers">
      <Row k="Period">{PERIOD_LABEL[metric.period]}</Row>
      <Row k="Format">{metric.format}{metric.unit && metric.format === "number" ? ` (${metric.unit})` : ""}, {metric.decimals} decimals</Row>
      <Row k="Better when">{BETTER_WHEN[metric.polarity] ?? POLARITY_LABEL[metric.polarity]}</Row>
      <Row k="Target">{now.words}{now.fromSeries ? ` for ${periodLabel(now.period, metric.period, yearStart)}` : ""}</Row>
      <Row k="How progress to the target is measured">{ATTAINMENT_METHOD_LABEL[methodFor(metric, attainmentMethod)]}{metric.attainment_method ? "" : " (Workspace default)"}</Row>
    </SettingsGroup>
  );
}

/** The basis choice of a page's Correlation and the parameter that keeps it in a link. */
function basisOf(byValue: boolean): ["values" | "auto", Record<string, string>] {
  return byValue ? ["values", { basis: "values" }] : ["auto", {}];
}

/** Whether the person may paste or upload values for the Metric: it takes the web form, is not computed, and they submit it. The core checks again when they paste. */
function mayPaste(metric: { formula?: unknown; sources: string[] }, tokens: { submitter_id: string }[], personId: string): boolean {
  return !metric.formula && metric.sources.includes("web_form") && tokens.some((t) => t.submitter_id === personId);
}
