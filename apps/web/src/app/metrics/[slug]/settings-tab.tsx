// The Settings tab of a Metric's page (GLOSSARY: Metric, Source, Feed, Derived Metric, Workflow): "How this number works"
// (where the numbers come from, when they arrive, what happens then) and the cards below it. A server component: it
// is handed what the page already read for this person, and what it reads itself goes through the core as them.
import type { ReactNode } from "react";
import type { Actor } from "@ziffr/core/actor";
import { ASK_NOTE_DEFAULT, ASK_NOTE_LABEL, ASK_NOTE_SETTING } from "@ziffr/core/ask-note";
import { ATTAINMENT_METHOD_LABEL, methodFor } from "@ziffr/core/attainment-method";
import { CALCULATION_NOTE_LABEL } from "@ziffr/core/calculation-note";
import { hasRange, rangeWords } from "@ziffr/core/allowed-range";
import { formulaChoices } from "@ziffr/core/derived-metrics";
import { expectedSetting } from "@ziffr/core/expected-feeds";
import { POLARITY_LABEL, RULE_LABEL, SOURCE_LABEL } from "@ziffr/core/format";
import { formulaInputs } from "@ziffr/core/formula";
import { choiceOf } from "@ziffr/core/metric-choices";
import { handOverChoices } from "@ziffr/core/metric-owner";
import { PERIOD_LABEL, periodLabel, shiftPeriod, type YearStart } from "@ziffr/core/periods";
import { askingFor, fitsPlainAsk } from "@ziffr/core/schedule-rhythm";
import { approvalOf } from "@/lib/approval-of";
import { uploadReminderNext } from "@ziffr/core/upload-reminders";
import { ratingTargetStep, ratingTargetWords } from "@ziffr/core/rating-target";
import type { Metric, Profile, SourceId, Workflow } from "@ziffr/core/types";
import { Person } from "@/components/avatar";
import { CalculationWords } from "@/components/calculation-note";
import { PageCard } from "@/components/page-templates";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { AskEvery } from "@/components/metric-workflow";
import { reminderWords } from "@/app/sources/spreadsheet/reminder-words";
import { PhoneAwareLink } from "@/components/phone-menu";
import { PERIOD_VALUE_LABEL } from "@/lib/period-words";
import { periodWord } from "@/app/sources/spreadsheet/shared";
import { ReminderSwitch } from "@/app/sources/spreadsheet/reminder-switch";
import type { RangeFacts } from "./allowed-range-block";
import { EditDetails } from "./edit-details";
import { ExpectedBy } from "./expected-by";
import { HandOver } from "./hand-over";
import { HideFromListsRow } from "./hide-from-lists-row";
import { MetricTagsRow } from "./metric-tags";
import { ScaleSettings } from "./rating-overview";
import { ChangeSource, CorrectValue, EditFormula, SheetFileLine, type SourceKind } from "./settings-controls";
import { BETTER_WHEN, Row, SettingsGroup } from "./settings-rows";
import { SlugRow } from "./slug-row";
import { SourcesEditor } from "./sources-editor";

const LINK = "underline max-md:inline-flex max-md:min-h-11 max-md:items-center";
const SECTIONS = [["how", "How this number works"], ["about", "About"], ["number", "The number"], ["offered", "Offered to others"], ["keep", "Keep, archive, delete"]] as const;
/** The rows of a card: a rule above and between them, the same room in each. */
const ROWS = "divide-y divide-border border-t border-border *:py-3";

/** Where the numbers come from: a calculation, else a Feed, else a file, else people. */
function sourceKind(metric: { formula?: unknown; total?: unknown; connect_way?: string | null }, { fed, byFile }: { fed: boolean; byFile: boolean }): SourceKind {
  if (metric.formula || metric.total) return "calculated";
  if (fed) return "system";
  if (byFile || metric.connect_way === "spreadsheet") return "file";
  return metric.connect_way === "system" ? "system" : "people";
}

type Range = RangeFacts;

/** What the page hands the tab. `metric` is the stored one; `shown` names only inputs this person sees. */
export type SettingsTabProps = {
  actor: Actor; /** The Metric, its formula naming only what this person sees. */ metric: Metric; /** Set for a Derived Metric; `whole` when they see every input of it. */ calculation: { whole: boolean } | null; demo: boolean; canEdit: boolean; isOwner: boolean; rating: boolean;
  tokens: { feed?: unknown }[]; people: Record<string, Profile>;
  mine: { id: number; usedAt: string; remind: boolean; tab: string | null; line: string | null } | null; byFile: boolean; canCorrect: boolean;
  workflows: Workflow[]; workflowId: number | null;
  /** The Metrics this person sees: for "used by" and for the inputs of a calculation. */
  seen: (Pick<Metric, "id" | "slug" | "name" | "period"> & { workflow_id?: number | null })[];
  series: Record<string, { period: string }[]>; last?: string; today: string;
  range: Range; now: { words: string; fromSeries: boolean; period: string }; derived: ReactNode | Parameters<typeof CalculationWords>[0]["derived"]; formula: Parameters<typeof CalculationWords>[0]["formula"];
  yearStart: YearStart; attainmentMethod: Parameters<typeof methodFor>[1];
  edit: Omit<Parameters<typeof EditDetails>[0], "part" | "label">;
  otherNames: string[]; notSetUp: ReadonlySet<SourceId>;
  /** Question 3's choices, the people and Feeds lists, Offers, Retention and the danger rows, built by the page. */
  arrival: ReactNode; peopleList: ReactNode; feedList: ReactNode; offers: ReactNode; keep: ReactNode;
};

/** A label, its value and the action that changes it, on one line. */
function Fact({ k, action, children, help }: { k: string; action?: ReactNode; children: ReactNode; help?: ReactNode }) {
  return <Row k={k} help={help}><span className="flex flex-wrap items-center gap-x-1.5">{children}{action && <><span aria-hidden>·</span>{action}</>}</span></Row>;
}

/** A named thing with one line under it and what can be done with it on the right. */
function Line({ title, under, action }: { title: ReactNode; under?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        {under && <p className="text-muted-foreground [overflow-wrap:anywhere]">{under}</p>}
      </div>
      {action}
    </div>
  );
}

/** One of the three questions: a card of its own with a numbered dot. */
function Question({ n, title, children }: { n: 1 | 2 | 3; title: string; children: ReactNode }) {
  return (
    <PageCard title={<span className="flex items-center gap-3"><span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground text-sm text-background">{n}</span><span><span className="sr-only">{n}. </span>{title}</span></span>}>
      <div className="space-y-3 text-sm">{children}</div>
    </PageCard>
  );
}

/** A small heading over a group of cards. */
function Group({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <div id={id} className="flex scroll-mt-20 flex-col gap-3">
      <h2 className="pt-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h2>
      {children}
    </div>
  );
}

/** Question 2: when the numbers come, and what asks or reminds. */
function WhenTheyArrive({ p, source, span, workflow, approval, next, waitingFor, asked, reminder, expected, editNote }: {
  p: SettingsTabProps; source: SourceKind; span: string; workflow: SettingsTabProps["workflows"][number] | undefined; approval: boolean;
  next: string | null; waitingFor: (string | undefined)[]; asked: string | null; reminder: string | undefined;
  expected: Awaited<ReturnType<typeof expectedSetting>> | null; editNote: ReactNode;
}) {
  const { metric, demo, canEdit, yearStart } = p;
  const calculated = source === "calculated";
  // Unticking takes the whole Workflow away, so it is offered only where that loses nothing but the asking.
  const plain = !p.workflowId || Boolean(workflow && fitsPlainAsk(workflow.config, p.metric.period));
  return (
    <Question n={2} title="When do they arrive?">
      {calculated && (
        <>
          <p>As soon as all the numbers it uses are in for a {span}. It changes again when one of them is corrected.</p>
          {next && <p className="text-muted-foreground">Waiting now: {waitingFor.length ? `${waitingFor.join(", ")} for ${periodLabel(next, metric.period, yearStart)}` : "nothing"}.</p>}
        </>
      )}
      {source === "people" && (
        <>
          <AskEvery metricId={metric.id} span={span} on={Boolean(p.workflowId)} says={asked} disabled={!p.isOwner || demo || !plain || Boolean(metric.archived_at)} why={!p.isOwner || plain ? null : approval ? "The approval in 3 asks for it. Choose “published straight away” there to stop asking." : "Its Workflow does more than ask. Change or remove it on the Workflows page."} />
          {workflow && <p><PhoneAwareLink href={`/workflows?id=${workflow.id}`} className={LINK}>Change day, time or reminders</PhoneAwareLink></p>}
        </>
      )}
      {source === "file" && (
        <>
          {p.mine ? <ReminderSwitch metricId={metric.id} on={p.mine.remind} label="Remind me to upload" hint={reminder} /> : <p className="text-muted-foreground">Who uploads the file can have Ziffr remind them.</p>}
          {p.mine && (
            <div className="border-t border-border pt-3">
              <Line title="Or let the file come by itself" under="A ready n8n workflow fetches it from OneDrive, SharePoint or Google Drive." action={<PhoneAwareLink plain href={`/sources/spreadsheet/${p.mine.id}`} className={buttonVariants({ variant: "outline", className: "min-h-11" })}>Set up</PhoneAwareLink>} />
            </div>
          )}
        </>
      )}
      {expected && <ExpectedBy metricId={metric.id} days={expected.days} tell={expected.tell} canChange={canEdit && !demo} canTell={!demo} />}
      {source === "system" && <p className="text-muted-foreground">When the other system sends is set there, not in Ziffr.</p>}
      {source === "people" && (
        <dl className={ROWS}>
          <Row k="Values arrive by" help={<>The ways an answer is accepted. A request for a value goes only by a way ticked here. Each person chooses which of these they use in their own settings. <PhoneAwareLink plain href="/connectors/who-gets-what" className="underline">Who gets what, where</PhoneAwareLink></>}>{canEdit ? <SourcesEditor metricId={metric.id} sources={metric.sources} notSetUp={[...p.notSetUp]} /> : metric.sources.filter((s) => !p.notSetUp.has(s)).map((s) => SOURCE_LABEL[s]).join(", ") || "None"}</Row>
          <Fact k={ASK_NOTE_SETTING} action={metric.total ? undefined : editNote}>{ASK_NOTE_LABEL[metric.ask_note ?? ASK_NOTE_DEFAULT]}</Fact>
        </dl>
      )}
    </Question>
  );
}

/** Question 3: approval, the allowed range and putting a number right. */
function WhenOneArrives({ p, calculated, editRange }: { p: SettingsTabProps; calculated: boolean; editRange: ReactNode }) {
  const { rating } = p;
  const range = p.range.range;
  return (
    <Question n={3} title={calculated ? "What happens when it is worked out?" : "What happens when one arrives?"}>
      {calculated ? <p>It is published straight away. Approval happens on the numbers it uses.</p> : p.arrival}
      {!calculated && !rating && p.range.on && (
        <dl className={ROWS}>
          {!rating && p.range.on && (
            <Fact k="Allowed range" action={p.isOwner && p.range.forEdit ? editRange : undefined}>{hasRange(range) ? rangeWords(range) : "None · a number outside it is held"}</Fact>
          )}
          {!rating && p.range.on && hasRange(range) && p.range.outside > 0 && <Row k="Outside it">{p.range.outside === 1 ? "1 recorded value is" : `${p.range.outside} recorded values are`} outside the allowed range.</Row>}
          {!rating && p.range.on && hasRange(range) && p.isOwner && p.range.noApprover && <Row k="Nobody to approve">A value you send outside the range has nobody else to ask. Share this Metric with someone who can approve.</Row>}
        </dl>
      )}
    </Question>
  );
}

/** The whole tab. */
export async function SettingsTab(p: SettingsTabProps) {
  const { actor, metric, calculation, demo, canEdit, rating, yearStart } = p;
  const span = periodWord(metric.period);
  const fed = p.tokens.some((t) => t.feed);
  const source = calculation ? "calculated" : sourceKind(metric, { fed, byFile: p.byFile });
  const calculated = source === "calculated";
  const workflow = p.workflows.find((w) => w.id === p.workflowId);
  const approval = approvalOf(workflow?.config).scope !== null;
  const edit = (part: "rule" | "forecasts" | "note" | "range", label: string) => (canEdit ? <EditDetails {...p.edit} part={part} label={label} link /> : undefined);
  const [expected, asking, reminder, choicesAll] = await Promise.all([
    !calculated && fed ? expectedSetting(actor, metric.id).catch(() => null) : null,
    source === "people" && workflow ? askingFor(actor, metric.id).catch(() => null) : null,
    source === "file" && p.mine ? uploadReminderNext(actor, [metric.id]).catch(() => []) : [],
    // A formula is offered for editing only to who sees every input of it: `shown` leaves out the ones they do not.
    calculation?.whole && canEdit && !demo && !metric.archived_at ? formulaChoices(actor).catch(() => []) : null,
  ]);
  const choices = choicesAll?.filter((c) => c.period === metric.period && c.slug !== metric.slug) ?? [];
  // The next period a calculation waits for, and which of its inputs have no number for it yet.
  const next = p.last ? shiftPeriod(p.last, metric.period, 1) : null;
  const waitingFor = calculation && next && next < p.today && typeof metric.formula === "string"
    ? formulaInputs(metric.formula).filter((slug) => !p.series[slug]?.some((v) => v.period === next)).map((slug) => p.seen.find((m) => m.slug === slug)?.name).filter(Boolean)
    : [];
  const now = `${metric.name} now comes from: ${{ people: "people who type it in", file: "your spreadsheet file", system: "another system", calculated: "a calculation" }[source]}.`;
  const canChange = canEdit && !demo && !calculated && !rating && !metric.archived_at;
  const change = canChange && <ChangeSource slug={metric.slug} current={source} now={now} />;
  const asked = asking && `${asking.days[0]!.toUpperCase()}${asking.days.slice(1)} at ${asking.hour}:00${asking.way ? `, ${asking.way}` : ""}.${asking.day ? ` Next: ${new Date(`${asking.day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}.` : ""}`;
  const range = p.range.range;
  const uploaded = p.mine && new Date(p.mine.usedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
  return (
    <div className="flex max-w-(--layout-reading) flex-col gap-3">
      <nav aria-label="On this page" className="flex flex-wrap items-center gap-x-1.5 text-sm">
        <span className="text-muted-foreground">On this page:</span>
        {SECTIONS.filter(([id]) => (id !== "offered" || p.offers) && (id !== "keep" || p.keep)).map(([id, name], i) => (
          <span key={id} className="inline-flex items-center gap-x-1.5">{i > 0 && <span aria-hidden>·</span>}<a href={`#${id}`} className={LINK}>{name}</a></span>
        ))}
      </nav>

      <Group id="how" title="How this number works">
        <Question n={1} title="Where do the numbers come from?">
          <div className="border-t border-border pt-3">
            {source === "people" && <Line title="People type it in" action={change} />}
            {source === "file" && <Line title={p.mine ? "Your spreadsheet file" : "A spreadsheet file"} under={p.mine ? <SheetFileLine sourceId={p.mine.id} rest={[p.mine.tab, p.mine.line && `line “${p.mine.line}”`].filter(Boolean).join(", ")} uploaded={uploaded!} /> : "Nothing of yours is connected to it."} action={change} />}
            {source === "system" && <Line title="Another system" under="A Feed sends the number. Nobody types it." action={change} />}
            {calculated && <Line title="Calculated" under="Ziffr works it out. Nobody types it and nobody is asked." />}
          </div>
          {source === "people" && <div className="border-t border-border pt-3">{p.peopleList}</div>}
          {source === "file" && (
            <div className="flex flex-wrap gap-2">
              {p.mine ? (
                <>
                  <a href={`/metrics/${metric.slug}/upload`} className={buttonVariants({ className: "min-h-11" })}>Upload a new file</a>
                  <PhoneAwareLink plain href={`/sources/spreadsheet/${p.mine.id}`} className={buttonVariants({ variant: "outline", className: "min-h-11" })}>Pick another cell</PhoneAwareLink>
                </>
              ) : canChange && <a href={`/metrics/${metric.slug}/connect?way=spreadsheet`} className={buttonVariants({ variant: "outline", className: "min-h-11" })}>Connect your file</a>}
            </div>
          )}
          {source === "system" && (
            <div className="space-y-2 border-t border-border pt-3">
              {!fed && canChange && <a href={`/metrics/${metric.slug}/connect?way=system`} className={buttonVariants({ variant: "outline", className: "min-h-11" })}>Connect it</a>}
              {p.feedList}
            </div>
          )}
          {calculated && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <div className="min-w-0">{metric.total ? <p>It adds up other Metrics; they are listed on the <a href="?" className={LINK}>Overview</a>.</p> : <CalculationWords note={null} derived={p.derived as Parameters<typeof CalculationWords>[0]["derived"]} formula={p.formula} />}</div>
              {choicesAll && <EditFormula metricId={metric.id} formula={String(metric.formula)} choices={choices} />}
            </div>
          )}
          {!calculated && (
            <dl className={ROWS}>
              <Fact k={PERIOD_VALUE_LABEL} action={edit("rule", "Change")}>{RULE_LABEL[choiceOf(metric)]}</Fact>
              <Fact k="Forecasts for later months" action={edit("forecasts", "Change")}>{metric.accepts_future ? "Accepted up to 8 periods ahead" : "Not accepted"}</Fact>
            </dl>
          )}
          {/* Everyone else who may send a number, folded into one row so nothing is lost. */}
          {!calculated && (source !== "system" || p.peopleList) && (source === "system" || canEdit || fed) && (
            <details className="border-t border-border">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5"><span className="text-muted-foreground">Who else may send a number</span><span aria-hidden>·</span><span className="underline">Change</span></summary>
              <div className="space-y-4 pb-1">
                {source !== "people" && p.peopleList}
                {source !== "system" && p.feedList}
              </div>
            </details>
          )}
        </Question>

        <WhenTheyArrive p={p} source={source} span={span} workflow={workflow} approval={approval} next={next} waitingFor={waitingFor} asked={asked} reminder={reminder[0] ? `${reminderWords(reminder[0])}.` : undefined} expected={expected} editNote={edit("note", "Change")} />
        <WhenOneArrives p={p} calculated={calculated} editRange={edit("range", hasRange(range) ? "Change" : "Set")} />
        {p.canCorrect && !calculated && (
          <Card className="px-(--card-spacing) text-sm">
            <Line title="Correct a number by hand" under="Only if the source is wrong or late. You and the Owners may do this." action={<CorrectValue />} />
          </Card>
        )}
        {calculated && <Card className="px-(--card-spacing) text-xs text-muted-foreground">A calculated number cannot be corrected by hand. Correct the number it is built from.</Card>}
        {source === "people" && <p className="text-xs text-muted-foreground">Anyone listed in 1 can also open their form and send a number at any time.</p>}
      </Group>

      <Group id="about" title="About">
        <PageCard title="About this Metric" action={canEdit && <EditDetails {...p.edit} part="about" link />}>
          <dl className={`${ROWS} text-sm`}>
            <Row k="Owner"><span className="flex flex-wrap items-center gap-2"><Person p={p.people[metric.owner_id]} />{!demo && <HandOver metricId={metric.id} name={metric.name} choices={await handOverChoices(actor, metric.id)} />}</span></Row>
            {!metric.description && !metric.calculation_note && !p.derived
              ? <Row k={`Description and ${CALCULATION_NOTE_LABEL.toLowerCase()}`}><span className="text-muted-foreground">Not written down yet.</span></Row>
              : (
                <>
                  <Row k="Description">{metric.description || <span className="text-muted-foreground">None yet.</span>}</Row>
                  <Row k={CALCULATION_NOTE_LABEL}>
                    {metric.calculation_note || p.derived
                      ? <CalculationWords note={metric.calculation_note} derived={p.derived as Parameters<typeof CalculationWords>[0]["derived"]} formula={p.formula} />
                      : <span className="text-muted-foreground">Not written down yet.</span>}
                  </Row>
                </>
              )}
            <Row k="Tags"><MetricTagsRow actor={actor} metricId={metric.id} /></Row>
            <Row k="Other names">{p.otherNames.length > 0 ? p.otherNames.join(", ") : <span className="text-muted-foreground">None.</span>}</Row>
            <SlugRow slug={metric.slug} />
            {/* A display setting for the Metric's owner and the Workspace Owners; the core decides again (spec 0119). */}
            <HideFromListsRow actor={actor} ownerId={metric.owner_id} metricId={metric.id} slug={metric.slug} hidden={Boolean(metric.hidden_from_lists)} demo={demo} />
          </dl>
        </PageCard>
      </Group>

      <Group id="number" title="The number">
        <PageCard title="How it is shown and judged" action={canEdit && <EditDetails {...p.edit} part="number" link />}>
          <div className="text-sm"><NumberRows metric={metric} now={p.now} yearStart={yearStart} attainmentMethod={p.attainmentMethod} currency={p.edit.money.unit} /></div>
        </PageCard>
      </Group>

      {p.offers && <Group id="offered" title="Offered to others">{p.offers}</Group>}
      {p.keep && (
        <Group id="keep" title="Keep, archive, delete">
          <Card className="gap-0 divide-y divide-border px-(--card-spacing) text-sm *:py-3 *:first:pt-0 *:last:pb-0">{p.keep}</Card>
        </Group>
      )}
    </div>
  );
}

/** Period, format, direction, the target now and how progress to it is measured. Takes only the fields it shows. */
function NumberRows({ metric, now, yearStart, attainmentMethod, currency }: { /** The Workspace's money unit, to tell money from another number. */ currency: string; metric: Metric; now: SettingsTabProps["now"]; yearStart: YearStart; attainmentMethod: SettingsTabProps["attainmentMethod"] }) {
  // A Rating: its Scale read only, in place of the rows that only mean something for a number.
  if (metric.kind === "rating") {
    return (
      <SettingsGroup title="Rating" first>
        <Row k="Period">{PERIOD_LABEL[metric.period]}</Row>
        <Row k="Better when">{BETTER_WHEN[metric.polarity] ?? POLARITY_LABEL[metric.polarity]}</Row>
        <Row k="Target" help="The Step this Rating should reach. Set it on the Targets tab.">{ratingTargetWords(metric) ?? "No target"}</Row>
        <Row k="The Scale" help="The Scale can't be changed."><ScaleSettings scale={metric.scale} polarity={metric.polarity} target={ratingTargetStep(metric)} /></Row>
      </SettingsGroup>
    );
  }
  return (
    <dl className={ROWS}>
      <Row k="Period">{PERIOD_LABEL[metric.period]}</Row>
      <Row k="Format">{formatWords(metric, currency)}, {metric.decimals} decimals</Row>
      <Row k="Better when">{BETTER_WHEN[metric.polarity] ?? POLARITY_LABEL[metric.polarity]}</Row>
      <Row k="Target">{now.words}{now.fromSeries ? ` for ${periodLabel(now.period, metric.period, yearStart)}` : ""}{/^no target/i.test(now.words) ? " · set on the Targets tab" : ""}</Row>
      <Row k="Progress to the target">{ATTAINMENT_METHOD_LABEL[methodFor(metric, attainmentMethod)]}{metric.attainment_method ? "" : " (Workspace default)"}</Row>
    </dl>
  );
}

/** "Money (€)", "Number (days)" or "Percent": a number counted in a currency is money, whatever its stored format. */
function formatWords(metric: Metric, currency: string) {
  if (metric.format === "percent") return "Percent";
  const unit = metric.unit.trim();
  const money = metric.format === "currency" || unit === currency.trim() || unit === "€" || unit === "$" || /^[A-Z]{3}$/.test(unit);
  if (money) return `Money (${unit || currency.trim()})`;
  return unit ? `Number (${unit})` : "Number";
}
