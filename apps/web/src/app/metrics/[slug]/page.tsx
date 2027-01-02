// A Metric's page (GLOSSARY: Metric, Comparison, Target Series, Observation, Action, Workflow): its numbers first,
// then one tab each for analyses, targets, history and how values arrive, instead of one long scroll.
import { missingQuestion } from "@ziffr/core/analyses-design";
import { analysesPlanOf } from "@ziffr/core/analyses-plan";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { metricConnection } from "@ziffr/core/metric-connect";
import { spreadsheetSourceFor } from "@ziffr/core/spreadsheet-sources";
import { shiftPeriod } from "@ziffr/core/periods";
import { periodWord } from "@/app/sources/spreadsheet/shared";
import { FileLine, UploadNewFile } from "./fed";
import { ProvisionalValue } from "@/views/provisional-note";
import { ProposedUpdate } from "@/components/update-request";
import { promoteHref } from "@/lib/promote";
import { AllowedRangeGroup, rangeFacts } from "./allowed-range-block";
import { tagsLeftOffEntry } from "@ziffr/core/pack-tags";
import { NEW_METRIC_PARTLY } from "@ziffr/core/new-metric-settings";
import { Suspense, type ComponentProps } from "react";
import { notFound, redirect } from "next/navigation";
import { Info, Sigma } from "lucide-react";
import { getAttainmentMethod, getForecastRows, getLastValues, getForecasts, getMetricSeries, getNumberStyle, getProfiles, getSeriesValues, getToday, getYearStart } from "@/lib/data";
import { ATTAINMENT_METHOD_LABEL, methodFor } from "@ziffr/core/attainment-method";
import { ComparisonsCard } from "./comparisons-card";
import { resolverFrom } from "@ziffr/core/compare";
import { whoCanBeAsked } from "@ziffr/core/questions";
import { inputsProblem, withoutUnseenInputs } from "@ziffr/core/formula";
import { CALCULATION_NOTE_LABEL } from "@ziffr/core/calculation-note";
import { CalculationWords } from "@/components/calculation-note";
import { TargetsEditor } from "./series-form";
import { MetricTabs } from "./metric-tabs";
import type { Actor } from "@ziffr/core/actor";
import { chartNotes } from "@ziffr/core/chart-notes";
import { addNoteLink, LatestNote, metricNotes } from "./metric-notes";
import { HistoryTab } from "./history-tab";
import { ArchivedNote } from "./archived-note";
import { MadeUpNote } from "./made-up-note";
import { StoppedCalculation } from "./stopped-calculation";
import { UsesOffered } from "./uses-offered";
import { calculationStopWords } from "@ziffr/core/calculated-stop";
import { HideFromListsInEdit, HideFromListsRow } from "./hide-from-lists-row";
import { SlugRow } from "./slug-row";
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
import { offersOfMetricPage, settingsReads } from "./offers-read";
import { canEditMetric } from "@ziffr/core/metrics";
import { joiningSubmitters, waitingSubmitters } from "@ziffr/core/waiting-submitters";
import { joiningNote, waitingNote } from "./waiting-words";
import { isMetricPinned } from "@ziffr/core/pinned-metrics";
import { featureAccess } from "@ziffr/core/feature-access";
import { readingOnce } from "@ziffr/core/sharing";
import { otherNamesOfMetrics } from "@ziffr/core/submitted-names";
import { firstAsksFor } from "@ziffr/core/first-asks";
import { MetricInfo } from "@/components/metric-setup-card";
import { WhoSubmits } from "./who-submits";
import { PeriodLock } from "./period-lock";
import { StopNotes } from "./stop-notes";
import { SourcesEditor } from "./sources-editor";
import { EditDetails } from "./edit-details";
import { choiceOf } from "@ziffr/core/metric-choices";
import { MetricDescription } from "./metric-intro";
import { MetricTagChips, MetricTagsRow } from "./metric-tags";
import { currentActor, viewerId } from "@/lib/viewer";
import { metricExtras } from "@ziffr/core/page-data";
import { lockedMetricPage } from "@/components/locked-kit";
import { can } from "@ziffr/core/actor";
import { feedNames } from "@ziffr/core/feeds";
import { mcpAddress } from "@/lib/remote-mcp";
import { POLARITY_LABEL, RULE_LABEL, SOURCE_LABEL } from "@ziffr/core/format";
import { ASK_NOTE_DEFAULT, ASK_NOTE_LABEL, ASK_NOTE_SETTING } from "@ziffr/core/ask-note";
import { FORECAST_MIN_POINTS } from "@ziffr/core/forecast";
import { bestForecast, forecastTooWide, NO_FORECAST_WIDE, withTakeawayBand } from "@ziffr/core/methods/forecast-choice";
import { SEASON_LENGTH } from "@ziffr/core/suitability";
import { DetailPage, PageCard } from "@/components/page-templates";
import { SegmentLinks } from "@/components/segment-links";
import { Card, CardContent } from "@/components/ui/card";
import { chartRange } from "./chart-range";
import { LatestFigures } from "./latest-figures";
import { ratingCheckIns, nothingToDraw } from "./rating-check-ins";
import { ScaleSettings, noteReadFor, ratingBlocks } from "./rating-overview";
import { RatingTargetCard } from "./rating-target-picker";
import { ratingTargetStep, ratingTargetWords } from "@ziffr/core/rating-target";
import { CopyRating } from "./copy-rating";
import { OpenQuestions } from "./overview-aside";
import { BreakdownAside } from "./breakdown-aside";
import { RecordValue, type CheckInOffer, type RecordOffer } from "./record-value";
import { Person } from "@/components/avatar";
import { Badge } from "@/components/ui/badge";
import { MetricWorkspace } from "./workspace";
import { MetricToolbar } from "./metric-toolbar";
import { tabFor, WhereUsedTab } from "./where-used-tab";
import { recordingOffer } from "@ziffr/core/record-own-value";
import { lastCheckInNote } from "@ziffr/core/value-notes";
import { ratingCheckIn } from "@ziffr/ee-goals";
import { undoOfferList } from "@ziffr/core/undo-offer";
import { UndoNotes } from "./undo-value-button";
import { fillInOffer } from "@ziffr/core/fill-in-offer";
import { canAskNow } from "@ziffr/core/ask-now";
import { askingStops } from "@ziffr/core/prompt-preview";
import { MetricWorkflow } from "@/components/metric-workflow";
import { alertMeData } from "./alert-me";
import type { PeriodState, Workflow } from "@ziffr/core/types";
import { getGroups, getRawShares, readableActions, visibleDashboards, visibleMetricIds } from "@/lib/access";
import { isDemo } from "@/lib/auth";
import { visitorsMayChangeDemo } from "@/lib/demo-visit-action";
import { PERIOD_LABEL, periodLabel } from "@ziffr/core/periods";
import { moneyUnit } from "@ziffr/core/units";
import { NotApprovedMark, SoFarMark } from "@/views/approval-mark";
import { countView } from "@/lib/count-view";
import { unreachableSources } from "@ziffr/core/what-works-here";
import { PhoneAwareLink } from "@/components/phone-menu";
import { BETTER_WHEN, Row, SettingsGroup } from "./settings-rows";

// What the forecast and the analyses of a daily Metric work from.
const DAILY_WINDOW = 90;
const TABS = [
  { id: "overview", label: "Overview" },
  { id: "targets", label: "Targets" },
  { id: "history", label: "History" },
  { id: "where-used", label: "Where used" },
  { id: "settings", label: "Settings" },
] as const;
type Tab = (typeof TABS)[number]["id"];
// The tabs that take the full width of the page.
const WIDE_TABS: ReadonlySet<Tab> = new Set(["history", "where-used"]);

/** One metric: its latest value, chart and comparisons, and tabs for analyses, targets, history and settings. */
/** The sentence under a just-created Metric: only for its owner and Editors, and only right after creating it. */
const createdNoteFor = (created: string | undefined, canEdit: boolean, actor: Parameters<typeof firstAsksFor>[0], id: number) => (created && canEdit ? firstAsksFor(actor, id) : Promise.resolve(null));

/** "Connect it" (spec 0150): a Metric meant to get numbers from a spreadsheet or system that has none yet. Shown only
 * where the core says this person may connect it. */
async function ConnectIt({ empty, actor, id, by, slug }: { empty: boolean; actor: Actor; id: number; by?: "spreadsheet" | "system" | null; slug: string }) {
  if (!empty || !by) return null;
  const c = await metricConnection(actor, id);
  if (!c || c.arrived) return null;
  return (
    <Card className="mb-3"><CardContent className="flex flex-wrap items-center justify-between gap-2">
      <span>{c.connectWay === "spreadsheet" ? "No numbers yet: your spreadsheet is not connected." : "No numbers yet from your system."}</span>
      <Link href={`/metrics/${slug}/connect`} className={buttonVariants({ className: "max-sm:min-h-11" })}>Connect it</Link>
    </CardContent></Card>
  );
}

/** Who is named and not asked yet: names only, for the owner and Editors (the core refuses anyone else); nothing waits in
 * the demo or for a calculation. */
const waitingFor = (actor: Actor, metric: { id: number; formula?: unknown }, mayChange: boolean, demo: boolean) => (mayChange && !demo && !metric.formula ? waitingSubmitters(actor, metric.id) : Promise.resolve([]));

const joiningFor = (actor: Actor, metric: { id: number; formula?: unknown }, mayChange: boolean, justMade: string | undefined, demo: boolean) => (mayChange && justMade && !demo && !metric.formula ? joiningSubmitters(actor, metric.id) : Promise.resolve([]));

/** The sentence over a just-created Metric: a Derived Metric needs no values, so it says so instead of "no values yet". */
function CreatedNote({ joining, derived, total, note, demo, tagsLeftOut, partly, left, standIn, waiting, notAsked }: { notAsked: boolean; joining: string; left: boolean; standIn: boolean; waiting: string; derived: boolean; total: boolean; note: string | null; demo: boolean; tagsLeftOut: string[]; partly: boolean }) {
  return (
    <Card className="mb-3"><CardContent>
      <span className="font-medium">Metric created.</span>{" "}
      {total ? "It adds up other Metrics, so nobody is asked for it: a period has a sum once every one counted in it has a value." : derived ? "It is calculated from other Metrics, so nobody is asked for it: it has a value in each period its inputs do." : <>It has no values yet. {note}</>}
      {demo && !derived && <>{" "}<PhoneAwareLink plain href="/connectors/coming-in/replies" className="font-medium underline">Go to Replies</PhoneAwareLink> to answer it.</>}
      {joining && <p className="mt-1">{joining}</p>}
      {waiting && <p className="mt-1">{waiting}</p>}
      {partly && <p className="mt-1">{NEW_METRIC_PARTLY}</p>}
      {notAsked && <p className="mt-1">Nobody will be asked for it: Ziffr could not set up a Workflow for you. Values can still be entered here.</p>}
      {left && <p className="mt-1">Not everyone you named could be added. Check Who submits on the Settings tab.</p>}
      {standIn && <p className="mt-1">The Stand-in could not be set. The Metric Owner can set it under Who submits on the Settings tab.</p>}
      {tagsLeftOut.length > 0 && <p className="mt-1">The Tag limits (10 per Metric, 200 in the Workspace) kept {tagsLeftOut.map((t) => `“${t}”`).join(", ")} off it. Merge or delete Tags that are not needed, then add them by hand.</p>}
    </CardContent></Card>
  );
}

// The notes the chart on the Overview marks its points with, as the core lets this person see them.
async function notesOnChart(actor: Actor, tab: string, metricId: number, points: readonly { period: string }[]) {
  if (tab !== "overview") return undefined;
  return (await chartNotes(actor, [{ metricId, periods: points.map((p) => p.period) }]))[metricId];
}

/** Whether the person pinned the Metric (GLOSSARY: Pinned Metric), or null where no pin is offered: a Guest has no Home,
 * the demo keeps no pins and an archived Metric is not offered. A Rating not yet pinned is offered only where the plan
 * includes Goals (pinMetric asks again). */
function pinState(actor: Actor, metric: { id: number; archived_at?: unknown }, demo: boolean, rating: unknown): Promise<boolean | null> {
  if (demo || actor.role === "guest" || metric.archived_at) return Promise.resolve(null);
  return isMetricPinned(actor, metric.id).then(async (pinned) => (pinned || !rating || (await featureAccess(actor, "goals_ratings")).value ? pinned : null)).catch(() => null);
}

/** The settings line of a Metric that takes forecasts (GLOSSARY: Forecast); nothing where it takes none. */
function ForecastsRow({ on }: { on?: boolean }) {
  return on ? <Row k="Forecasts">Accepted up to 8 periods ahead</Row> : null;
}

/** The record offer with the Step question of a Rating (GLOSSARY: Check-in); on a plan without Ratings the form says so instead of going missing. */
async function withCheckIn(actor: Parameters<typeof ratingCheckIn>[0], record: RecordOffer | null, metric: { id: number; kind?: string; polarity: CheckInOffer["polarity"]; period: Parameters<typeof periodLabel>[1] }, last: { period: string; value: number } | null | undefined, yearStart: Parameters<typeof periodLabel>[2]): Promise<RecordOffer | null> {
  if (!record || metric.kind !== "rating") return record;
  const c = await ratingCheckIn(actor, metric.id);
  const checkIn = c ? { question: c.question, steps: c.steps, polarity: metric.polarity, last: last ? { period: periodLabel(last.period, metric.period, yearStart), value: last.value, note: await lastCheckInNote(actor, metric.id, last.period) } : null } : { unavailable: "Your plan no longer includes Ratings, so no new check-in is taken. What is recorded stays." };
  // Where the person records for several people, each offer asks the same Step question.
  return { ...record, checkIn, also: record.also?.map((o) => ({ ...o, checkIn })) };
}

/** Whom the Question form may offer; read only for the Overview, the one tab that has the form. */
async function askableOn(tab: string, actor: Parameters<typeof whoCanBeAsked>[0], metricId: number, people: { id: string; contact?: boolean }[]): Promise<string[]> {
  return tab === "overview" ? whoCanBeAsked(actor, metricId, people.filter((p) => !p.contact).map((p) => p.id)) : [];
}

/** Whether "What you set up" opens by itself: not beside a template's download, which opens instead (two panels would lie on top of each other). */
const opensAbout = (sp: { created?: string; template?: string }) => Boolean(sp.created && !sp.template);

/** The points the page draws: a daily Metric's latest ones only. */
const drawnPoints = <T,>(period: string, all: T[]) => (period === "day" ? all.slice(-DAILY_WINDOW) : all);

// The Metric page's own forecast is the forecast question (spec 0116): without it in the plan there is no band and no note about one.
async function ownForecast(actor: Actor, points: Parameters<typeof bestForecast>[0], period: Parameters<typeof bestForecast>[1]) {
  if (missingQuestion(["forecast"], await analysesPlanOf(actor.workspaceId))) return { fc: null, forecastNote: null };
  const fc = bestForecast(points, period, SEASON_LENGTH[period]);
  const forecastNote = !fc && points.length > 0 ? (forecastTooWide(points) ? NO_FORECAST_WIDE : `Forecast once there are ${FORECAST_MIN_POINTS} ${period}s of values`) : null;
  return { fc, forecastNote };
}

/** Where a Metric's values come from when a file or a system sends them (GLOSSARY: Spreadsheet Source, Source), and what the
 * page then offers instead of "Record a value". `mine` is only ever the viewer's own Source. */
async function fedBy(actor: Actor, metric: { id: number; slug: string; unit?: string | null; period: Parameters<typeof periodWord>[0]; formula?: unknown; connect_way?: string | null }, { tokens, recordOffer, demo, peopleById }: {
  tokens: { feed?: unknown; submitter_id: string }[]; recordOffer: RecordOffer | null; demo: boolean; peopleById: Record<string, { name: string } | undefined>;
}) {
  // Fed by a file: a Place of this person's own, or meant to be and no system sends. `connect_way` alone is not enough,
  // as naming another Submitter clears it. Only their own Source is read, so nothing here is about anyone else's file.
  const bySystem = tokens.filter((t) => t.feed);
  const mine = recordOffer && !recordOffer.checkIn && !recordOffer.forWhom && !metric.formula && !demo ? await spreadsheetSourceFor(actor, metric.id) : null;
  const byFile = Boolean(mine) || (Boolean(recordOffer) && !recordOffer?.checkIn && !recordOffer?.forWhom && !demo && metric.connect_way === "spreadsheet" && bySystem.length === 0);
  const fed = byFile || bySystem.length > 0;
  const senders = bySystem.map((t) => peopleById[t.submitter_id]?.name).filter(Boolean).join(", ") || "a system";
  const span = periodWord(metric.period);
  const byHand = fed && recordOffer && !recordOffer.checkIn ? { offer: recordOffer, words: {
    from: byFile ? "your spreadsheet" : senders, wrong: byFile ? "the file" : "what it sends",
    period: span[0].toUpperCase() + span.slice(1), value: metric.unit ? `Value in ${metric.unit}` : "Value",
    ...(byFile ? { note: `If your next file has a different number for the same ${span}, Ziffr shows you both before anything is replaced.` } : {}),
  } } : null;
  const upload = byFile ? `/metrics/${metric.slug}/upload` : null;
  // A Rating is checked in on by a person, whatever else sends to it: its "Check in" stays.
  return { mine, ownOffer: fed && !recordOffer?.checkIn ? null : recordOffer, byFile, byHand, upload, senders: bySystem.length > 0 ? senders : "", span };
}

/** The line above a fed Metric: the file last used and when the next value is due, or who sends the values. */
function FedLine({ byFile, senders, mine, last, metric, yearStart, span }: {
  byFile: boolean; senders: string; mine: { id: number; usedAt: string; remind: boolean } | null; last?: string; metric: { id: number; period: Parameters<typeof periodLabel>[1] }; yearStart: Parameters<typeof periodLabel>[2]; span: string;
}) {
  if (!byFile) return senders ? <p className="text-sm text-muted-foreground">Values are sent by {senders}.</p> : null;
  return (
    <FileLine reminder={mine ? { metricId: metric.id, on: mine.remind } : undefined} period={last ? periodLabel(last, metric.period, yearStart) : null} sourceId={mine?.id ?? null} uploaded={mine ? new Date(mine.usedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : null}
      next={last ? `Next value due: ${periodLabel(shiftPeriod(last, metric.period, 1), metric.period, yearStart)}, after the ${span} ends.` : null} />
  );
}

export default async function MetricPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ vs?: string; created?: string; partly?: string; left?: string; standin?: string; notasked?: string; bp?: string; full?: string; tab?: string; suggest?: string; basis?: string; range?: string; back?: string | string[]; template?: string; feed?: string; ask?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  // The old Analysis tab is the Analysis Canvas now, with this Metric on it; old links and bookmarks go there.
  if (sp.tab === "analysis") redirect(`/analyze?metric=${encodeURIComponent(slug)}`);
  const asked: Tab = TABS.some((t) => t.id === sp.tab) ? (sp.tab as Tab) : "overview";
    // The acting person is read with the rest: it only names who asks, and every read below still checks what they may see.
  // Only the Analysis tab sets this Metric against the others; every other tab reads this one's values and inputs only.
  const [{ metrics, series, targets: aimedTargets, condensed }, people, viewer, demo, yearStart, numberStyle, attainmentMethod, today, actor] = await Promise.all([getMetricSeries(slug), getProfiles(), viewerId(), isDemo(), getYearStart(), getNumberStyle(), getAttainmentMethod(), getToday(), currentActor()]);
  // Where visitors may change the demo (spec 0051) a Metric is archived and brought back there too; the core refuses the seed's own.
  const demoChangesP = demo ? visitorsMayChangeDemo() : Promise.resolve(false);
  const metric = metrics.find((m) => m.slug === slug);
  // The same reads whether or not the slug exists, then one answer for "missing" and "not shared with you": no name, no hint (rule 3, #3390).
  const visible = await visibleMetricIds(viewer, metrics);
  if (!metric || !visible.has(metric.id)) notFound();
  // A locked Starter Kit's Metric: named, its values only downloaded.
  const locked = await lockedMetricPage(actor, metric, slug, demo);
  if (locked) return locked;
  // A Rating's Targets tab holds its one Target, a Step to reach (spec 0122), not targets by period.
  const rating = metric.kind === "rating";
  const { tabs, tab } = tabFor(TABS, asked, actor.role);
  // Links inside a tab keep the tab; everything else about the page is in its own parameter.
  const at = (extra: Record<string, string> = {}) => `?${new URLSearchParams({ ...(tab === "overview" ? {} : { tab }), ...extra })}`;
  const peopleById = Object.fromEntries(people.map((p) => [p.id, p]));
  const ownerName = peopleById[metric.owner_id]?.name ?? "the owner";

  const all = series[slug] ?? [];
  const points = drawnPoints(metric.period, all);
  const { fc, forecastNote } = await ownForecast(actor, points, metric.period);
  // The band drawn on the chart is the range the forecast Takeaway writes for the same period: one range, in the picture and in the words.
  const fcBand = fc ? withTakeawayBand(fc.points) : null;
  const last = all[all.length - 1];

  // What the page works from where words come out of it: a Metric this person does not see has no name there.
  const named = metrics.map((m) => (visible.has(m.id) ? m : { ...m, name: "a Metric not shared with you" }));
  const seenMetrics = metrics.filter((m) => visible.has(m.id));
  // What is handed to the parts of the page: a formula names only Metrics this person sees (rule 3).
  const sent = new Map(withoutUnseenInputs(metrics, new Set(seenMetrics.map((m) => m.slug))).map((m) => [m.id, m]));
  const shown = sent.get(metric.id)!;
  // Metrics of every period, each on its common period with this one (spec 0019); those kept to their own period say why.
  const resolve = resolverFrom(named, series, { targets: aimedTargets, condensed, yearStart });

  // The Question form offers only people who can see this Metric: asking anyone else is refused by the core, so the list never invites it.
  // It starts here and is awaited with the reads below.
  const askableP = askableOn(tab, actor, metric.id, people);
  // These reads do not depend on each other: they start together, and are awaited where the page needs them.
  const seriesValuesP = getSeriesValues([metric.id]);
  const canEditP = metric.owner_id === viewer ? Promise.resolve(true) : canEditMetric(actor, metric.id);
  const createdNoteP = canEditP.then((ok) => createdNoteFor(sp.created, ok, actor, metric.id));
  const pinnedP = pinState(actor, metric, demo, rating);
  const tagsLeftOffP = sp.created ? canEditP.then((ok) => (ok ? tagsLeftOffEntry(actor, metric.id) : [])) : Promise.resolve([] as Awaited<ReturnType<typeof tagsLeftOffEntry>>);
  const otherNamesP = tab === "settings" ? otherNamesOfMetrics(actor, [metric.id]).then((m) => m.get(metric.id) ?? []) : Promise.resolve([] as string[]);
  // Only a Metric this person sees is counted (the refusal above returns first); a number, never a person.
  void countView(actor, { kind: "metric", id: metric.id });
  // The reads below each check that this person sees the Metric; the answer is worked out once for all of them.
  const once = readingOnce();
  // Only Description shows the Feeds, the currency and what is asked next.
  const [actions, extras, dashboards, shares, groups, askable, archivable, record, alertMe, undo, stops, demoChanges, { choices, profile, guestStandIn, promptWays }, given, askableList, notSetUp] = await once(() => Promise.all([
    readableActions(viewer, { metricId: metric.id }),
    metricExtras(actor, metric.id, metric.period),
    visibleDashboards(viewer),
    getRawShares(),
    getGroups(),
    // Ask me now is for the owner who also submits it (spec 0021).
    canAskNow(actor, metric.id),
    // Its currency is the unit Edit details proposes when the Metric becomes a money one (spec 0022).
    // Owners, Admins and its owner archive it and bring it back (GLOSSARY: Archived Metric).
    canArchiveMetric(actor, metric.id),
    // Record a value is for someone who submits the Metric; the offer is null for everyone else (ticket #521).
    recordingOffer(actor, metric.id),
    alertMeData({ id: metric.id, name: metric.name }, demo),
    // Independent of the rest, so they start with it instead of in a second round.
    undoOfferList(actor, metric.id),
    askingStops(actor, metric.id),
    demoChangesP,
    // The Settings tab's own reads: the Feeds, the currency, the stand-ins and where each next Prompt goes.
    settingsReads(actor, metric.id, tab === "settings"),
    // Read only after the refusal above: forecasts are never asked for on behalf of someone who does not see the Metric.
    getForecasts(slug),
    askableP,
    // The empty Overview and Settings name only the channels that are set up here.
    unreachableSources(actor),
  ]));
  const askableIds = new Set(askableList);
  const { tokens, workflows, workflowId, state: wfState, period: wfPeriod, pending, soFar = [], provisional } = extras; 
  const { targets, projections } = await seriesValuesP;
  // Which rows were pasted shows in History (spec 0026), which reads its own rows (HistoryTab); only Description asks here whether any exist.
  const rowsShown = tab === "settings";
  const markers = [...new Set(actions.map((a) => a.period_start))];
  // Breakdown (GLOSSARY: Breakdown): any uploaded period, the latest by default.
  // Its rows are read in the Overview's own Suspense (BreakdownAside), after the headline.
  const isOwner = metric.owner_id === viewer;
  // The second round: what needs an answer of the first, again all started together.
  const [recordOffer, fillIn, kind, forecastRows, lastRows, checkIns, promote, { offersOn, offerList, offerTargets, anonymousSwitch }, range, calculationStopWordsShown] = await Promise.all([
    // A Rating is checked in on with a Step (GLOSSARY: Check-in); on a plan without Ratings the form says so instead of going missing.
    withCheckIn(actor, record, metric, last, yearStart),
    metric.formula || tab !== "settings" ? null : once(() => fillInOffer(actor, metric.id, wfPeriod)),
    aboutKind(actor, metric, { archivable, yearStart, seen: seenMetrics, pending, latest: last?.period, own: targets, aimed: aimedTargets }),
    rowsShown ? getForecastRows(metric.id) : [],
    rowsShown ? getLastValues(metric.id, 12) : [],
    // A Rating's Overview reads its last check-ins as recorded, Not applicable (-1) among them: the series above leave -1 out (the one reader, rating-reader.ts), so a
    // Rating's blocks and its timeline take the values here, one per period (the latest of the period wins). Never drawn as numbers.
    ratingCheckIns(metric.id, rating, tab),
    promoteHref("metric", metric.id),
    // Offers (spec 0088): read only for who may see them (the core returns nothing to anyone else), and only on the Settings tab.
    offersOfMetricPage(actor, metric.id, tab === "settings" && !demo),
    rangeFacts(metric, actor.workspaceId, actor.role, all, isOwner),
    // A calculation whose Offer ended (spec 0104 decision 2): read on its own, only for a Metric that reads offered numbers.
    metric.uses_offered_inputs && actor.role !== "guest" ? calculationStopWords(actor.workspaceId, metric.id) : null,
  ]);
  const { derived, formula, targets: tSeries, now } = kind;
  const pSeries = projections[metric.id] ?? [];
  // Tables on this page read like the chart: oldest on top, newest at the bottom.
  const obs = [...forecastRows, ...[...lastRows].reverse()];
  // Feeds are Submitters but nobody's colleague: the names of only those this page shows, as its Submitters or as
  // the senders of its values, so both say where a value came from.
  const feeds = tab === "history" ? {} : await feedNames(actor, [...tokens.map((t) => t.submitter_id), ...obs.map((o) => o.submitter_id ?? "")]);
  for (const [id, name] of Object.entries(feeds)) peopleById[id] ??= { id, name, role: "Feed", color: "var(--muted-foreground)", email: "", slack_handle: "" };
  const showOffers = offerList.length > 0 || (offersOn && (isOwner || actor.role === "owner"));
  // Its owner and its Editors change targets, description and Sources; deleting and sharing stay the owner's.
  const canEdit = await canEditP;
  const [waiting, joining] = await Promise.all([waitingFor(actor, metric, canEdit, demo), joiningFor(actor, metric, canEdit, sp.created, demo)]);
  const pinned = await pinnedP;
  const { mine, ownOffer, byFile, byHand, upload, senders, span } = await fedBy(actor, metric, { tokens, recordOffer, demo, peopleById });
  // Where each submitter's next Prompt goes and why (owner and Editors see everyone's, others only their own).
  // A Derived Metric's formula by its inputs' names, only for someone who sees every one of them.
  // Says nothing of the inputs but that their periods differ: it may be read by someone who cannot see them.
  const derivedProblem = inputsProblem(metric, named);
  // The first requests as the Outbox recorded them (owner and Editors); the entry Tags it lacks are recomputed, never read from the address.
  // Other Names are shared by everyone who sees the Metric (the core refuses one it hides), read only for the Settings tab: they show there, and fill the Edit details form of someone who may change them. Never on a View Link or in a Snapshot.
  const [otherNames, createdNote, tagsLeftOff] = await Promise.all([otherNamesP, createdNoteP, tagsLeftOffP]);

  // Value Notes as the core gives them to this person (spec 0064); only the Overview shows the latest one, the History tab reads its own.
  const notes = tab === "overview" ? await metricNotes(actor, metric, noteReadFor(metric, all, obs, checkIns)) : null;

  // The links that switch one card of the Overview keep what the other cards show.
  const kept: Record<string, string> = { ...(sp.range === "all" ? { range: "all" } : {}), ...(sp.full ? { full: "1" } : {}), ...(sp.bp ? { bp: sp.bp } : {}) };
  const view = (change: Record<string, string | null>) => at(Object.fromEntries(Object.entries({ ...kept, ...change }).filter((e): e is [string, string] => e[1] !== null)));
  const chart = chartRange(all, metric.period, sp.range === "all");
  // Only the Overview draws the chart; its points are the Metric's own periods, so each may carry its Value Note (spec 0064).
  const chartNoteMap = await notesOnChart(actor, tab, metric.id, chart.points);
  const mark = (period: string, short?: boolean) => (soFar.includes(period) ? <SoFarMark /> : <NotApprovedMark short={short} />);
  // A Rating's Overview is its own two blocks (the latest Step with its Scale, the last check-ins), not the figures, Comparisons and Breakdown of a number.
  const ratingParts = rating ? ratingBlocks(metric, { period: (start) => periodLabel(start, metric.period, yearStart), short: (start) => periodLabel(start, metric.period, yearStart, true), unapproved: (start) => (kind.unapproved.includes(start) ? mark(start) : undefined) }, checkIns, notes?.noted, recordOffer ? <div><RecordValue offer={recordOffer} /></div> : undefined, addNoteLink(notes, metric, yearStart)) : null;
  // Only Actions this person may read (`readableActions`).
  const open = actions.filter((a) => a.status === "open").sort((a, b) => b.period_start.localeCompare(a.period_start));
  const header = {
    title: (
      <span className="flex flex-wrap items-center gap-2">
        {metric.name}
        <Suspense fallback={null}><MetricInfo actor={actor} metricId={metric.id} slug={metric.slug} name={metric.name} justCreated={canEdit && opensAbout(sp)} note={metric.calculation_note} derived={derived} formula={formula} /></Suspense>
        {metric.formula && <Badge variant="secondary"><Sigma /> {kind.badge}</Badge>}
      </span>
    ),
    besideTitle: !isOwner && !canEdit,
    // Record a value is the one main button, for someone who submits the Metric; Edit is for who may change it; Share is the owner's; the rest is in the ⋯ menu.
    actions: (
      <MetricToolbar
        promote={promote}
        id={metric.id} pinned={pinned} people={people} metric={{ id: metric.id, name: metric.name, slug: metric.slug, description: metric.description, calculationNote: metric.calculation_note, unit: metric.unit, period: metric.period }} mcp={mcpAddress()} record={ownOffer} byHand={byHand} upload={upload} askable={askable} canEdit={canEdit} role={actor.role}
        share={isOwner ? { name: metric.name, ownerId: metric.owner_id, shares, groups, canInvite: can(actor, "manage-members"), warning: kind.shareWarning } : null} alert={alertMe ? { mine: alertMe.mine, choices: alertMe.choices, webhooks: alertMe.webhooks } : null}
        canDuplicate={can(actor, "create") && !metric.formula} canPaste={mayPaste(metric, tokens, actor.personId)} demo={demo} canCreateDashboard={can(actor, "create")} dashboards={dashboards.filter((d) => !d.archived_at && d.role !== "viewer").map((d) => ({ id: d.id, name: d.name }))}
        archive={{ allowed: archivable && (!demo || demoChanges), archived: Boolean(metric.archived_at), totals: kind.asked }} canDelete={isOwner && !demo}
      />
    ),
    phoneAction: upload ? <UploadNewFile href={upload} wide /> : ownOffer ? <RecordValue offer={ownOffer} wide /> : undefined,
    above: (
      <>
        {metric.description && <MetricDescription text={metric.description} />}
        <MetricTagChips actor={actor} metricId={metric.id} />
        <FedLine byFile={byFile} senders={senders} mine={mine} last={last?.period} metric={shown} yearStart={yearStart} span={span} />
        <ArchivedNote archivedAt={metric.archived_at ?? null} />
        {!demo && <MadeUpNote actor={actor} metricId={metric.id} />}
        <UsesOffered actor={actor} demo={demo} metricId={metric.id} calculated={metric.uses_offered_inputs === true} />
        {calculationStopWordsShown && <StoppedCalculation metricId={metric.id} canResume={canEdit && !demo} words={calculationStopWordsShown} />}
        <StopNotes stops={stops} viewer={viewer} /><UndoNotes offers={undo.offers} more={undo.more} moreAtLeast={undo.moreAtLeast} />
        <ProposedUpdate ask={sp.ask} slug={metric.slug} />
        <MetricTabs tabs={tabs.map((t) => ({ ...t, href: t.id === "overview" ? "?" : `?tab=${t.id}` }))} active={tab} />
      </>
    ),
  };

  return (
    // The whole page is the reading column, so header, tabs and cards end at the same edge. History keeps the full width: its two tables stand side by side.
    <div className={WIDE_TABS.has(tab) ? undefined : "layout-reading"}>
      {sp.created && <CreatedNote derived={Boolean(metric.formula)} total={Boolean(metric.total)} note={createdNote} demo={demo} tagsLeftOut={tagsLeftOff} partly={Boolean(sp.partly)} left={Boolean(sp.left)} standIn={Boolean(sp.standin)} notAsked={Boolean(sp.notasked)} waiting={waitingNote(waiting, actor.role === "owner")} joining={joiningNote(joining)} />}
      <ConnectIt empty={all.length === 0} actor={actor} id={metric.id} by={metric.connect_way} slug={slug} />
      <DetailPage {...header}>

      {tab === "overview" && (
        <div className="flat-cards flex min-w-0 flex-col gap-3">
          <ProvisionalValue metric={{ unit: metric.unit, unit_position: metric.unit_position, decimals: metric.decimals }} value={provisional} numberStyle={numberStyle} />
          {ratingParts ? ratingParts.latest : <LatestFigures addNote={addNoteLink(notes, shown, yearStart)} canSetTarget={canEdit} metric={metric} shown={shown} values={all} kind={kind} resolve={resolve} mark={mark} yearStart={yearStart} numberStyle={numberStyle} attainmentMethod={attainmentMethod} />}
          {metric.kind === "rating" && can(actor, "create") && !demo && <CopyRating metricId={metric.id} name={metric.name} />}
          {notes && <LatestNote notes={notes} yearStart={yearStart} metric={shown} numberStyle={numberStyle} />}
          {derivedProblem || nothingToDraw(checkIns, points) ? (
            <NoValues metric={metric} notSetUp={notSetUp} problem={derivedProblem} seen={seenMetrics} aimed={aimedTargets} offer={ownOffer} />
          ) : ratingParts ? (
            // A Rating's values are Steps: its check-ins over time, never the number chart.
            ratingParts.timeline
          ) : (
            <div className="keep-card"><MetricWorkspace provisional={provisional} numberStyle={numberStyle} metric={shown} targets={kind.targets} points={chart.points} title={chart.title} range={chart.recent && <SegmentLinks label="Chart range" items={[{ label: chart.recent, href: view({ range: null }), on: sp.range !== "all" }, { label: "All", href: view({ range: "all" }), on: sp.range === "all" }]} />} forecast={fcBand} planned={pSeries} given={given} forecastNote={forecastNote} markers={markers} notes={chartNoteMap} people={people.filter((p) => askableIds.has(p.id))} viewer={viewer} yearStart={yearStart} /></div>
          )}
          <OpenQuestions metric={shown} open={open} people={peopleById} yearStart={yearStart} className="" />
          {kind.total && <TotalPanel metric={shown} data={kind.total} values={all} yearStart={yearStart} numberStyle={numberStyle} periods={periodChoices(metric.period, yearStart, today)} />}
          {/* A Rating has no sums to compare: its last check-ins are listed instead. */}
          {ratingParts ? ratingParts.history : <Suspense fallback={<div className="stock h-48 rounded-[var(--radius-card)]" aria-hidden />}>
          {/* Its own component, so the headline and the chart are not held up by working the Comparisons out. */}
          <ComparisonsCard slug={slug} targets={tSeries} full={Boolean(sp.full)} toDateHref={view({ full: null })} fullHref={view({ full: "1" })} />
          </Suspense>}
          {kind.breakdown && (
            <Suspense fallback={<div className="stock h-40 rounded-[var(--radius-card)]" aria-hidden />}>
              <BreakdownAside metric={shown} metricId={metric.id} bp={sp.bp} all={all} href={(bp) => view({ bp })} yearStart={yearStart} numberStyle={numberStyle} />
            </Suspense>
          )}
        </div>
      )}

      {tab === "targets" && (rating
        ? <RatingTargetCard metricId={metric.id} scale={metric.scale} polarity={metric.polarity} targetMin={metric.target_min} targetMax={metric.target_max} canEdit={canEdit} ownerName={ownerName} />
        : <NumberTargets metric={shown} numberStyle={numberStyle} kind={kind} targets={tSeries} projections={pSeries} canEdit={canEdit} yearStart={yearStart} today={today} ownerName={ownerName} />)}

      <WhereUsedTab open={tab} actor={actor} metricId={metric.id} slug={metric.slug} />

      {tab === "history" && (
        <Suspense fallback={<div className="stock h-80 rounded-[var(--radius-card)]" aria-hidden />}>
          <PeriodLock metric={{ id: metric.id, period: metric.period, computed: Boolean(metric.formula) }} period={wfPeriod} state={(wfState as PeriodState | null) ?? null} yearStart={yearStart} isOwner={isOwner} />
          {/* Reads its own rows, so the rest of the page is already on screen while the table loads. */}
          <HistoryTab once={once} actor={actor} metric={shown} tokens={tokens} people={peopleById} actions={actions} points={all} pending={pending} soFar={soFar} yearStart={yearStart} numberStyle={numberStyle} demo={demo} paste={mayPaste(metric, tokens, actor.personId)} />
        </Suspense>
      )}

      {tab === "settings" && (
        <div className="flat-cards">
          <PageCard title={<span className="flex items-center gap-2"><Info aria-hidden className="size-4" /> Details</span>} action={canEdit && <EditDetails rating={rating} metric={shown} allowedRange={range.forEdit} otherNames={otherNames} money={moneyUnit(profile!.currency)} numberStyle={numberStyle} attainmentMethod={attainmentMethod} fixed={obs.length > 0 ? "values" : tSeries.length + pSeries.length > 0 ? "series" : null} />}>
            <div className="space-y-5 text-sm">
              <SettingsGroup title="About" first>
                <Row k="Owner"><span className="flex flex-wrap items-center gap-2"><Person p={peopleById[metric.owner_id]} />{!demo && <HandOver metricId={metric.id} name={metric.name} choices={await handOverChoices(actor, metric.id)} />}</span></Row>
                <Row k="Tags"><MetricTagsRow actor={actor} metricId={metric.id} /></Row>
                {/* A display setting for the Metric's owner and the Workspace Owners; the core decides again (spec 0119). */}
                <HideFromListsRow actor={actor} ownerId={metric.owner_id} metricId={metric.id} slug={metric.slug} hidden={Boolean(metric.hidden_from_lists)} demo={demo} />
                {otherNames.length > 0 && <Row k="Other names">{otherNames.join(", ")}</Row>}
                <SlugRow slug={metric.slug} />
                <Row k={CALCULATION_NOTE_LABEL}>
                  {metric.calculation_note || derived
                    ? <CalculationWords note={metric.calculation_note} derived={derived} formula={formula} />
                    : <span className="text-muted-foreground">Not written down yet.{canEdit ? " Add it with Edit details." : ""}</span>}
                </Row>
              </SettingsGroup>
              <NumbersGroup metric={{ period: metric.period, format: metric.format, unit: metric.unit, decimals: metric.decimals, polarity: metric.polarity, attainment_method: metric.attainment_method, kind: metric.kind, scale: metric.scale, target_min: metric.target_min, target_max: metric.target_max }} now={now} yearStart={yearStart} attainmentMethod={attainmentMethod} />
              {!metric.formula && (
                <SettingsGroup title="Where values come from">
                  <Row k="Values arrive by" help={<>The ways an answer is accepted. A request for a value goes only by a way ticked here. Each person chooses which of these they use in their own settings. <PhoneAwareLink plain href="/connectors/who-gets-what" className="underline">Who gets what, where</PhoneAwareLink></>}>{canEdit ? <SourcesEditor metricId={metric.id} sources={metric.sources} notSetUp={[...notSetUp]} /> : metric.sources.filter((s) => !notSetUp.has(s)).map((s) => SOURCE_LABEL[s]).join(", ") || "None"}</Row>
                  <Row k="How a period's value is made">{RULE_LABEL[choiceOf(metric)]}</Row>
                  <ForecastsRow on={metric.accepts_future} />
                  <Row k={ASK_NOTE_SETTING}>{ASK_NOTE_LABEL[metric.ask_note ?? ASK_NOTE_DEFAULT]}</Row>
                </SettingsGroup>
              )}
              {/* A Rating's values are Steps of its Scale: no amount can be out of range (the core refuses a range on it). */}
              {!rating && <AllowedRangeGroup facts={range} isOwner={isOwner} />}
            </div>
          </PageCard>
          {showOffers && <OffersSection metricId={metric.id} metricName={metric.name} offers={offerList} targets={offerTargets} canMake={offersOn} canSwitch={offersOn && (isOwner || actor.role === "owner")} anonymousSwitch={anonymousSwitch} />}
          <ValuesFlow computed={Boolean(metric.formula)} tokens={tokens} people={peopleById} workflows={workflows as Workflow[]} workflowId={workflowId} metricName={metric.name} />
          {!metric.formula && <MetricWorkflow metric={metric} yearStart={yearStart} workflowId={workflowId} workflows={workflows as Workflow[]} period={wfPeriod} state={(wfState as PeriodState | null) ?? null} isOwner={isOwner} fillIn={fillIn} numberStyle={numberStyle} />}
          {!metric.formula && <WhoSubmits waiting={waiting} actor={actor} metric={metric} tokens={tokens} people={peopleById} promptWays={promptWays} stopped={stops.people} canEdit={canEdit} demo={demo} workflow={workflowId !== null} feeds={choices} peopleList={people.map((p) => ({ id: p.id, name: p.name }))} guestStandIn={guestStandIn} asked={{ template: sp.template, feed: sp.feed }} />}
          {!metric.formula && <RetentionBox metric={metric} demo={demo} suggest={sp.suggest} />}
          <SettingsDanger metricId={metric.id} name={metric.name} archive={{ allowed: archivable && (!demo || demoChanges), archived: Boolean(metric.archived_at) }} canDelete={isOwner && !demo} />
        </div>
      )}
      </DetailPage>
    </div>
  );
}

/** The Targets tab of a number: what its targets are, and the editor of its Target Series and Projections. */
function NumberTargets({ metric, numberStyle, kind, targets, projections, canEdit, yearStart, today, ownerName }: { metric: ComponentProps<typeof TargetsEditor>["metric"] & ComponentProps<typeof TargetsExplained>["metric"]; numberStyle: ComponentProps<typeof TargetsEditor>["numberStyle"]; kind: { ownTargets: boolean; addedUp: ComponentProps<typeof NoOwnTargets>["addedUp"] }; targets: ComponentProps<typeof TargetsEditor>["targets"]; projections: ComponentProps<typeof TargetsEditor>["projections"]; canEdit: boolean; yearStart: ComponentProps<typeof TargetsEditor>["yearStart"]; today: ComponentProps<typeof TargetsEditor>["today"]; ownerName: string }) {
  return (
    // No card around these: each of the two sections below is a card of its own.
    <section aria-labelledby="targets-title">
      <h2 id="targets-title" className="text-base leading-snug font-semibold">Targets and planned values</h2>
      <TargetsExplained metric={metric} style={numberStyle} />
      {!kind.ownTargets ? <NoOwnTargets addedUp={kind.addedUp} /> : (
        <TargetsEditor metric={metric} targets={targets} projections={projections} canEdit={canEdit} yearStart={yearStart} today={today} numberStyle={numberStyle} />
      )}
      {!canEdit && kind.ownTargets && <p className="mt-3 text-xs text-muted-foreground">Only {ownerName} and people it is shared with as Editor change them.</p>}
    </section>
  );
}

/** The "Numbers" block of the Settings card: period, format, direction, the target now and how progress to it is measured. */
// Takes only the fields it shows, never the whole Metric (its formula names inputs the viewer may not see).
function NumbersGroup({ metric, now, yearStart, attainmentMethod }: { metric: { period: keyof typeof PERIOD_LABEL; format: string; unit: string | null; decimals: number; polarity: keyof typeof POLARITY_LABEL; attainment_method?: unknown; kind?: string | null; scale?: unknown; target_min?: unknown; target_max?: unknown }; now: { words: string; fromSeries: boolean; period: string }; yearStart: Parameters<typeof periodLabel>[2]; attainmentMethod: Parameters<typeof methodFor>[1]}) {
  // A Rating: its Scale read only, in place of the rows that only mean something for a number (format, decimals, target, progress).
  if (metric.kind === "rating") {
    return (
      <SettingsGroup title="Rating">
        <Row k="Period">{PERIOD_LABEL[metric.period]}</Row>
        <Row k="Better when">{BETTER_WHEN[metric.polarity] ?? POLARITY_LABEL[metric.polarity]}</Row>
        <Row k="Target" help="The Step this Rating should reach. Set it on the Targets tab.">{ratingTargetWords(metric) ?? "No target"}</Row>
        <Row k="The Scale" help="The Scale can't be changed."><ScaleSettings scale={metric.scale} polarity={metric.polarity} target={ratingTargetStep(metric)} /></Row>
      </SettingsGroup>
    );
  }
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

/** Whether the person may paste or upload values for the Metric: it takes the web form, is not computed, and they submit it. The core checks again when they paste. */
function mayPaste(metric: { formula?: unknown; sources: string[] }, tokens: { submitter_id: string }[], personId: string): boolean {
  return !metric.formula && metric.sources.includes("web_form") && tokens.some((t) => t.submitter_id === personId);
}
