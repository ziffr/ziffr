// The Settings tab of a Metric's page (GLOSSARY: Metric, Source, Feed, Derived Metric, Workflow): "How this number works"
// (where the numbers come from, when they arrive, what happens then) and the cards below it. A server component: it
// is handed what the page already read for this person, and what it reads itself goes through the core as them.
import type { ReactNode } from "react";
import type { Actor } from "@ziffr/core/actor";
import { ASK_NOTE_DEFAULT, ASK_NOTE_LABEL, ASK_NOTE_SETTING } from "@ziffr/core/ask-note";
import { ATTAINMENT_METHOD_LABEL, methodFor } from "@ziffr/core/attainment-method";
import { CALCULATION_NOTE_LABEL } from "@ziffr/core/calculation-note";
import { formulaChoices } from "@ziffr/core/derived-metrics";
import { expectedSetting } from "@ziffr/core/expected-feeds";
import { POLARITY_LABEL, RULE_LABEL, SOURCE_LABEL } from "@ziffr/core/format";
import { formulaInputs } from "@ziffr/core/formula";
import { choiceOf } from "@ziffr/core/metric-choices";
import { handOverChoices } from "@ziffr/core/metric-owner";
import { PERIOD_LABEL, periodLabel, shiftPeriod, type YearStart } from "@ziffr/core/periods";
import { ratingTargetStep, ratingTargetWords } from "@ziffr/core/rating-target";
import type { Metric, Profile, SourceId, Workflow } from "@ziffr/core/types";
import { Person } from "@/components/avatar";
import { CalculationWords } from "@/components/calculation-note";
import { PageCard } from "@/components/page-templates";
import { PhoneAwareLink } from "@/components/phone-menu";
import { PERIOD_VALUE_LABEL } from "@/lib/period-words";
import { periodWord } from "@/app/sources/spreadsheet/shared";
import { ReminderSwitch } from "@/app/sources/spreadsheet/reminder-switch";
import { AllowedRangeGroup, type RangeFacts } from "./allowed-range-block";
import { EditDetails } from "./edit-details";
import { ExpectedBy } from "./expected-by";
import { HandOver } from "./hand-over";
import { HideFromListsRow } from "./hide-from-lists-row";
import { MetricTagsRow } from "./metric-tags";
import { ScaleSettings } from "./rating-overview";
import { ChangeSource, CorrectValue, EditFormula, SeparateWorkflow, type SourceKind } from "./settings-controls";
import { BETTER_WHEN, Row, SettingsGroup } from "./settings-rows";
import { SlugRow } from "./slug-row";
import { SourcesEditor } from "./sources-editor";

const LINK = "underline max-md:inline-flex max-md:min-h-11 max-md:items-center";
const SECTIONS = [["how", "How this number works"], ["about", "About"], ["number", "The number"], ["offered", "Offered to others"], ["keep", "Keep, archive, delete"]] as const;

/** Where the numbers come from: a calculation, else a Feed, else a file, else people. */
export function sourceKind(metric: { formula?: unknown; total?: unknown; connect_way?: string | null }, { fed, byFile }: { fed: boolean; byFile: boolean }): SourceKind {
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
  mine: { id: number; usedAt: string; remind: boolean } | null; byFile: boolean; canCorrect: boolean;
  workflows: Workflow[]; workflowId: number | null;
  /** The Metrics this person sees: for "used by" and for the inputs of a calculation. */
  seen: (Pick<Metric, "id" | "slug" | "name" | "period"> & { workflow_id?: number | null })[];
  series: Record<string, { period: string }[]>; last?: string; today: string;
  range: Range; now: { words: string; fromSeries: boolean; period: string }; derived: ReactNode | Parameters<typeof CalculationWords>[0]["derived"]; formula: Parameters<typeof CalculationWords>[0]["formula"];
  yearStart: YearStart; attainmentMethod: Parameters<typeof methodFor>[1];
  edit: Omit<Parameters<typeof EditDetails>[0], "part" | "label">;
  otherNames: string[]; notSetUp: ReadonlySet<SourceId>;
  /** The Workflow card, the people and Feeds lists, "How a value gets in", Offers, Retention and the danger buttons, built by the page. */
  workflowCard: ReactNode; peopleList: ReactNode; feedList: ReactNode; flow: ReactNode; offers: ReactNode; keep: ReactNode;
};

/** A row of card 1 or 3 with its own Change or Set button. */
function Setting({ k, action, children, help }: { k: string; action?: ReactNode; children: ReactNode; help?: ReactNode }) {
  return <Row k={k} help={help}><span className="flex flex-wrap items-center justify-between gap-2"><span>{children}</span>{action}</span></Row>;
}

/** People who may also send a number where something else is the source: folded, so nothing is lost. */
function AlsoPeople({ children }: { children: ReactNode }) {
  return (
    <details className="group">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium underline">People who may also send a number</summary>
      <div className="pt-2">{children}</div>
    </details>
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
  const alsoUsedBy = workflow ? p.seen.filter((m) => m.workflow_id === workflow.id && m.id !== metric.id).length : 0;
  const approve = workflow?.config.steps.find((s) => s.type === "approve");
  const approvers = approve?.type === "approve" ? approve.approvers.map((id) => p.people[id]?.name ?? "someone").join(", ") : "";
  const edit = (part: "rule" | "forecasts" | "note" | "range", label?: string) => (canEdit ? <EditDetails {...p.edit} part={part} label={label} /> : undefined);
  const expected = !calculated && fed ? await expectedSetting(actor, metric.id).catch(() => null) : null;
  // A formula is offered for editing only to who sees every input of it: `shown` leaves out the ones they do not.
  const mayEditFormula = Boolean(calculation?.whole) && canEdit && !demo && !metric.archived_at;
  const choices = mayEditFormula ? (await formulaChoices(actor).catch(() => [])).filter((c) => c.period === metric.period && c.slug !== metric.slug) : [];
  // The next period a calculation waits for, and which of its inputs have no number for it yet.
  const next = p.last ? shiftPeriod(p.last, metric.period, 1) : null;
  const waitingFor = calculation && next && next < p.today && typeof metric.formula === "string"
    ? formulaInputs(metric.formula).filter((slug) => !p.series[slug]?.some((v) => v.period === next)).map((slug) => p.seen.find((m) => m.slug === slug)?.name).filter(Boolean)
    : [];
  const now = { people: "Now: people type it in.", file: "Now: your spreadsheet file.", system: "Now: another system.", calculated: "Now: calculated." }[source];
  const canChange = canEdit && !demo && !calculated && !rating && !metric.archived_at;
  const valueRows = (
    <>
      {!calculated && <Setting k={PERIOD_VALUE_LABEL} action={edit("rule")}>{RULE_LABEL[choiceOf(metric)]}</Setting>}
      {!calculated && <Setting k="Forecasts" action={edit("forecasts")}>{metric.accepts_future ? "Accepted up to 8 periods ahead" : "Not accepted"}</Setting>}
    </>
  );
  return (
    <div className="flex flex-col gap-3">
      <nav aria-label="On this page" className="flex flex-wrap items-center gap-x-3 text-sm">
        <span className="text-muted-foreground">On this page:</span>
        {SECTIONS.filter(([id]) => (id !== "offered" || p.offers) && (id !== "keep" || p.keep)).map(([id, name]) => <a key={id} href={`#${id}`} className={LINK}>{name}</a>)}
      </nav>

      <div id="how" className="flat-cards flex scroll-mt-20 flex-col">
        <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">How this number works</h2>

        <PageCard title="1. Where do the numbers come from?" action={canChange && <ChangeSource slug={metric.slug} current={source} now={now} />}>
          <div className="space-y-4 text-sm">
            {source === "people" && (
              <>
                <p className="font-medium">People type it in</p>
                {p.peopleList}
              </>
            )}
            {source === "file" && (
              <>
                <p className="font-medium">{p.mine ? "Your spreadsheet file" : "A spreadsheet file"}</p>
                {p.mine ? (
                  <p>Last uploaded {new Date(p.mine.usedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}. <PhoneAwareLink plain href={`/sources/spreadsheet/${p.mine.id}`} className={LINK}>Pick another cell</PhoneAwareLink></p>
                ) : (
                  <p className="text-muted-foreground">Nothing of yours is connected to it.{canChange && <> <a href={`/metrics/${metric.slug}/connect?way=spreadsheet`} className={LINK}>Connect your file</a></>}</p>
                )}
                {p.mine && <a href={`/metrics/${metric.slug}/upload`} className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 font-medium text-primary-foreground">Upload a new file</a>}
                {p.peopleList && <AlsoPeople>{p.peopleList}</AlsoPeople>}
              </>
            )}
            {source === "system" && (
              <>
                <p className="font-medium">Another system</p>
                <p>A Feed sends the number. Nobody types it.</p>
                {!fed && canChange && <p><a href={`/metrics/${metric.slug}/connect?way=system`} className={LINK}>Connect it</a></p>}
                {p.feedList}
                {p.peopleList && <AlsoPeople>{p.peopleList}</AlsoPeople>}
              </>
            )}
            {calculated && (
              <>
                <p className="font-medium">Calculated</p>
                <p>Ziffr works it out. Nobody types it and nobody is asked.</p>
                {metric.total ? <p>It adds up other Metrics; they are listed on the <a href="?" className={LINK}>Overview</a>.</p> : <div><CalculationWords note={null} derived={p.derived as Parameters<typeof CalculationWords>[0]["derived"]} formula={p.formula} /></div>}
                {mayEditFormula && <EditFormula metricId={metric.id} formula={String(metric.formula)} choices={choices} />}
              </>
            )}
            {/* A Feed can be given to a Metric people type: the same list, so it can still be added from here. */}
            {!calculated && source !== "system" && canEdit && (
              <details>
                <summary className="flex min-h-11 cursor-pointer items-center font-medium underline">Feeds</summary>
                <div className="pt-2">{p.feedList}</div>
              </details>
            )}
            {!calculated && <dl className="divide-y divide-border border-t border-border">{valueRows}</dl>}
          </div>
        </PageCard>

        <PageCard title="2. When do they arrive?">
          <div className="space-y-4 text-sm">
            {calculated && (
              <>
                <p>As soon as all the numbers it uses are in for a {span}. It changes again when one of them is corrected.</p>
                {waitingFor.length > 0 && next && <p className="text-muted-foreground">Waiting now for {periodLabel(next, metric.period, yearStart)}: {waitingFor.join(", ")}.</p>}
              </>
            )}
            {source === "people" && (
              <p>{workflow ? <>The Workflow “{workflow.name}” asks for it every {span}. <PhoneAwareLink href={`/workflows?id=${workflow.id}`} className={LINK}>Change day, time or reminders</PhoneAwareLink></> : <>Nobody is asked automatically. Choose a Workflow in 3 to ask every {span}.</>}</p>
            )}
            {source === "file" && (
              <>
                {p.mine ? <ReminderSwitch metricId={metric.id} on={p.mine.remind} /> : <p className="text-muted-foreground">Who uploads the file can have Ziffr remind them.</p>}
                {p.mine && <p>Or let the file come by itself: a ready n8n workflow fetches it from OneDrive, SharePoint or Google Drive. <PhoneAwareLink plain href={`/sources/spreadsheet/${p.mine.id}`} className={LINK}>Set up</PhoneAwareLink></p>}
              </>
            )}
            {expected && <ExpectedBy metricId={metric.id} days={expected.days} tell={expected.tell} canChange={canEdit && !demo} canTell={!demo} />}
            {source === "system" && <p className="text-muted-foreground">When the other system sends is set there, not in Ziffr.</p>}
            {!calculated && (
              <dl className="divide-y divide-border border-t border-border">
                <Row k="Values arrive by" help={<>The ways an answer is accepted. A request for a value goes only by a way ticked here. Each person chooses which of these they use in their own settings. <PhoneAwareLink plain href="/connectors/who-gets-what" className="underline">Who gets what, where</PhoneAwareLink></>}>{canEdit ? <SourcesEditor metricId={metric.id} sources={metric.sources} notSetUp={[...p.notSetUp]} /> : metric.sources.filter((s) => !p.notSetUp.has(s)).map((s) => SOURCE_LABEL[s]).join(", ") || "None"}</Row>
                <Setting k={ASK_NOTE_SETTING} action={metric.total ? undefined : edit("note")}>{ASK_NOTE_LABEL[metric.ask_note ?? ASK_NOTE_DEFAULT]}</Setting>
              </dl>
            )}
          </div>
        </PageCard>

        <PageCard title={calculated ? "3. What happens when it is worked out?" : "3. What happens when one arrives?"}>
          <div className="space-y-4 text-sm">
            {calculated ? <p>It is published straight away. Approval happens on the numbers it uses.</p> : (
              <>
                <p>{approvers ? `Someone approves it first: ${approvers}. It is shown to others only after the yes.` : "It is published straight away. Everyone who may see this Metric sees it at once."}</p>
                {p.workflowCard}
                {workflow && (
                  <p className="flex flex-wrap items-center gap-2">
                    <span>{alsoUsedBy > 0 ? `“${workflow.name}” is also used by ${alsoUsedBy === 1 ? "1 other Metric" : `${alsoUsedBy} other Metrics`}. A change there changes theirs too.` : `Only this Metric uses “${workflow.name}” among the ones you see.`}</span>
                    {alsoUsedBy > 0 && p.isOwner && !demo && workflow.owner_id === actor.personId && <SeparateWorkflow metricId={metric.id} workflowId={workflow.id} />}
                  </p>
                )}
              </>
            )}
            {p.flow}
            {!rating && p.range.on && (
              <>
                <AllowedRangeGroup facts={p.range} isOwner={p.isOwner} />
                {p.isOwner && p.range.forEdit && <EditDetails {...p.edit} part="range" label={p.range.range.min === null && p.range.range.max === null ? "Set" : "Change"} />}
              </>
            )}
            {calculated ? <p className="text-muted-foreground">A calculated number cannot be corrected by hand. Correct the number it is built from.</p> : p.canCorrect && (
              <dl className="border-t border-border"><Setting k="Correct a number by hand" help="Only if the source is wrong or late." action={<CorrectValue />}>You can enter it yourself</Setting></dl>
            )}
          </div>
        </PageCard>
      </div>

      <div id="about" className="scroll-mt-20">
        <PageCard title="About this Metric" action={canEdit && <EditDetails {...p.edit} part="about" />}>
          <dl className="divide-y divide-border text-sm">
            <Row k="Owner"><span className="flex flex-wrap items-center gap-2"><Person p={p.people[metric.owner_id]} />{!demo && <HandOver metricId={metric.id} name={metric.name} choices={await handOverChoices(actor, metric.id)} />}</span></Row>
            <Row k="Description">{metric.description || <span className="text-muted-foreground">None yet.</span>}</Row>
            <Row k={CALCULATION_NOTE_LABEL}>
              {metric.calculation_note || p.derived
                ? <CalculationWords note={metric.calculation_note} derived={p.derived as Parameters<typeof CalculationWords>[0]["derived"]} formula={p.formula} />
                : <span className="text-muted-foreground">Not written down yet.{canEdit ? " Add it with Edit." : ""}</span>}
            </Row>
            <Row k="Tags"><MetricTagsRow actor={actor} metricId={metric.id} /></Row>
            <Row k="Other names">{p.otherNames.length > 0 ? p.otherNames.join(", ") : <span className="text-muted-foreground">None.</span>}</Row>
            <SlugRow slug={metric.slug} />
            {/* A display setting for the Metric's owner and the Workspace Owners; the core decides again (spec 0119). */}
            <HideFromListsRow actor={actor} ownerId={metric.owner_id} metricId={metric.id} slug={metric.slug} hidden={Boolean(metric.hidden_from_lists)} demo={demo} />
          </dl>
        </PageCard>
      </div>

      <div id="number" className="scroll-mt-20">
        <PageCard title="How it is shown and judged" action={canEdit && <EditDetails {...p.edit} part="number" />}>
          <div className="text-sm"><NumberRows metric={metric} now={p.now} yearStart={yearStart} attainmentMethod={p.attainmentMethod} /></div>
        </PageCard>
      </div>

      {p.offers && <div id="offered" className="flat-cards scroll-mt-20">{p.offers}</div>}
      {p.keep && (
        <div id="keep" className="flat-cards flex scroll-mt-20 flex-col">
          <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Keep, archive, delete</h2>
          {p.keep}
        </div>
      )}
    </div>
  );
}

/** Period, format, direction, the target now and how progress to it is measured. Takes only the fields it shows. */
function NumberRows({ metric, now, yearStart, attainmentMethod }: { metric: Metric; now: SettingsTabProps["now"]; yearStart: YearStart; attainmentMethod: SettingsTabProps["attainmentMethod"] }) {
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
    <dl className="divide-y divide-border">
      <Row k="Period">{PERIOD_LABEL[metric.period]}</Row>
      <Row k="Format">{metric.format}{metric.unit && metric.format === "number" ? ` (${metric.unit})` : ""}, {metric.decimals} decimals</Row>
      <Row k="Better when">{BETTER_WHEN[metric.polarity] ?? POLARITY_LABEL[metric.polarity]}</Row>
      <Row k="Target">{now.words}{now.fromSeries ? ` for ${periodLabel(now.period, metric.period, yearStart)}` : ""}</Row>
      <Row k="How progress to the target is measured">{ATTAINMENT_METHOD_LABEL[methodFor(metric, attainmentMethod)]}{metric.attainment_method ? "" : " (Workspace default)"}</Row>
    </dl>
  );
}
