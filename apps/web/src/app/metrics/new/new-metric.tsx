// New metric (spec 0150; GLOSSARY: Metric, Metric Catalog): everything the wizard is drawn from, shared by its own page
// and by First Steps (spec 0151), so both show the very same wizard.
import { rhythmPreview } from "@ziffr/core/schedule-rhythm";
import { NativeSelect } from "@/components/ui/native-select";
import { feedChoices } from "@ziffr/core/feeds";
import { feedTemplates } from "@ziffr/core/feed-template-download";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { metricCatalog } from "@ziffr/core/page-data";
import { metricDraftFrom, type MetricDraft } from "@ziffr/core/metrics";
import { can, Forbidden } from "@ziffr/core/actor";
import { mayUseMetricFile } from "@ziffr/core/metrics-from-file-may";
import { getMetrics, getNumberStyle, getProfiles, getAttainmentMethod, getYearStart, getToday } from "@/lib/data";
import { moneyUnit } from "@ziffr/core/units";
import { AttainmentMethodField } from "../attainment-method-field";
import { ATTAINMENT_METHOD_LABEL } from "@ziffr/core/attainment-method";
import { MoreOptions } from "./more-options";
import { currentActor, viewerId } from "@/lib/viewer";
import { visibleMetricIds } from "@/lib/access";
import { isArchived } from "@ziffr/core/metric-row";
import { mayAddPack } from "@ziffr/core/packs";
import { packMetricChoices } from "@ziffr/core/pack-pick";
import { extraChoices } from "./extra-choices";
import { newMetricRefusal } from "@ziffr/core/workspace-limits";
import { metricsOfLimit, nearLimitNote } from "@ziffr/core/workspace-usage";
import { PageHeader } from "@/components/page-header";
import type { CatalogMetric, MetricDescription, PeriodChoice, SourceId } from "@ziffr/core/types";
import { PERIOD_CHOICES } from "@ziffr/core/metric-choices";
import { SOURCES } from "@/sources";
import { isDemo, signedIn } from "@/lib/auth";
import { newMetricAskWays } from "@ziffr/core/new-metric-settings";
import { CONNECTORS } from "@ziffr/core/connectors/index";
import { AskNoteField } from "../ask-note-field";
import { ASK_NOTE_DEFAULT } from "@ziffr/core/ask-note";
import { totalChoices } from "@ziffr/core/total-page";
import { peopleOutlook } from "@ziffr/core/waiting-submitters";
import { formulaChoices } from "@ziffr/core/derived-metrics";
import { workspaceProfile } from "@ziffr/core/workspace-settings";
import { INDUSTRY_LABEL } from "@ziffr/core/workspace-profile";
import { teamsOffered } from "@ziffr/core/teams-api";
import { MetricWizard, type WizardInitial, type WizardOnboarding } from "./wizard";
import { UnitDecimals, UnitSide } from "../unit-fields";
import { RULE_LABEL } from "@ziffr/core/format";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ExtraSettings } from "./extra-settings";
import { nameFromAddress } from "./name-from-address";
import { AggregationSelect } from "./aggregation-field";
import { FOLDING_NOTE, PERIOD_VALUE_HELP, PERIOD_VALUE_LABEL, PERIODS_ADD_UP_HELP, PERIODS_ADD_UP_LABEL } from "@/lib/period-words";
import { featureAccess } from "@ziffr/core/feature-access";
import { whatsAppPreviewOn } from "@ziffr/core/whatsapp-connection";

const RULE_HINT: Record<PeriodChoice, string> = {
  reject: "The first value is final, for numbers that must not change once given.",
  overwrite: "Good for figures reported again in full: the latest report wins.",
  add: "Good for counts reported in pieces (“3 deals”, then “2 more”).",
  keep_both: "Every value is stored; the period shows the newest. Nothing is added or averaged.",
  average: "For levels read several times, such as a temperature or a score.",
  min: "For the low point, such as the smallest stock level.",
  max: "For the peak, such as the highest number of visitors at once.",
};

/** What the form starts from: a description whose rule is one of the choices. */
type Start = Omit<MetricDescription, "submission_rule"> & { submission_rule: PeriodChoice };

const BLANK: Start = {
  name: "",
  aggregation: "sum",
  description: "",
  unit: "",
  unit_position: "after",
  format: "number",
  decimals: 0,
  period: "month",
  submission_rule: "overwrite",
  polarity: "higher",
  target_min: null,
  target_max: null,
  sources: ["web_form", "mail", "slack", "teams", "telegram", "whatsapp", "api"],
  attainment_method: null,
};


/** Whether a Source has a box here: Teams only where offered (spec 0076), WhatsApp while a preview (spec 0075). */
const offeredWith = (teams: boolean) => (id: SourceId) => (id !== "teams" || teams) && (id !== "whatsapp" || whatsAppPreviewOn());

/** What the address may preselect. */
export type NewMetricQuery = { catalog?: string; scratch?: string; copy?: string; derived?: string; add?: string; rating?: string; name?: string };

/** The wizard with what it reads. Inside First Steps (`onboarding`) it has no page header and no calculation, and goes on to
 * the next chapter instead of the Metric's page. */
export async function NewMetric({ sp, onboarding }: { sp: NewMetricQuery; onboarding?: WizardOnboarding }) {
  // The Metric Catalog and the form are for people who may create; the core refuses a Guest too.
  if (!can(await currentActor(), "create")) notFound();
  const items = (await metricCatalog(await currentActor())) as unknown as CatalogMetric[];
  const picked = sp.catalog ? items.find((c) => c.id === Number(sp.catalog)) : undefined;
  // A duplicate starts from a Metric the person sees; the core refuses Guests and Metrics hidden from them.
  const copy = sp.copy ? await draftOrNull(Number(sp.copy)) : null;
  if (sp.copy && !copy) notFound();

  const offered = offeredWith(await teamsOffered((await currentActor()).workspaceId));
  // Near the Workspace Limit, everyone sees how many it holds of how many (spec 0029), on the Catalog and the form.
  const note = nearLimitNote(await metricsOfLimit(await currentActor()));
  // Deep links preselect: "?derived=1" (with "?add=1" for a Total) the calculation in step 3, "?rating=1" the Format.
  const plain = !picked && !copy;
  const initial: WizardInitial = {
    rating: plain && Boolean(sp.rating),
    source: plain && sp.derived ? "calculated" : "someone",
    way: sp.add ? "total" : "formula",
  };
  // A new Metric takes values every way Ziffr knows (web form, email, Slack), so each submitter can use what suits
  // them; a duplicate keeps its original's. The owner can narrow it here or later on the Metric's Description tab.
  const actor = await currentActor();
  const [people, viewer, demo, profile, numberStyle, attainmentMethod, refusal, allMetrics, feeds, formulas, totals, yearStart, today, ratings, choices, outlook] = await Promise.all([getProfiles(), viewerId(), isDemo(), workspaceProfile(actor), getNumberStyle(), getAttainmentMethod(), newMetricRefusal(actor), getMetrics(), feedChoices(actor), formulaChoices(actor), totalChoices(actor), getYearStart(), getToday(), featureAccess(actor, "goals_ratings"), extraChoices(actor), peopleOutlook(actor)]);
  // The suggestions while typing: Metrics the person sees (the same visibility as their Metrics list), the entries of
  // Packs added to the Workspace (only for those who may add a Pack; the core decides again) and the catalog. Only
  // names, slugs and the few fields a suggestion shows go to the browser.
  const seen = await visibleMetricIds(viewer, allMetrics);
  const own = allMetrics.filter((m) => !isArchived(m) && seen.has(m.id)).slice(0, 2000).map((m) => ({ slug: m.slug, name: m.name }));
  const packs = mayAddPack(actor) ? (await packMetricChoices(actor).catch(() => [])).flatMap((p) => p.entries.filter((e) => e.onePer === null).map((e) => ({ installId: p.installId, pack: p.name, key: e.key, name: e.name, period: e.period, unit: e.unit }))) : [];
  const [account, ways, every] = await Promise.all([signedIn(), newMetricAskWays(actor), rhythmPreview(actor)]);
  const askMe = { email: account?.verifiedEmail ?? null, ways: ways.map((c) => CONNECTORS[c].label), workflowId: copy?.workflow ? String(copy.workflow.id) : "", workflows: choices.workflows, every };
  const fit = profile.industry ? { industry: profile.industry, segment: profile.segment, label: INDUSTRY_LABEL[profile.industry] } : null;
  // A new money Metric starts with the unit of the Workspace Profile's currency (spec 0022), one from the catalog too.
  const money = moneyUnit(profile.currency);
  const d: Start = copy ?? (picked && onboarding && picked.period === "month" ? { ...picked, period: "week", sources: BLANK.sources, attainment_method: null, ask_note: picked.ask_note ?? undefined, ...(picked.format === "currency" ? money : {}) } : picked ? { ...picked, ...(picked.format === "currency" ? money : {}), sources: BLANK.sources, attainment_method: null, ask_note: picked.ask_note ?? undefined } : BLANK);
  // A Feed is never made or connected in the demo; Owners and Admins make one, others choose.
  const mayCreateFeeds = !demo && (actor.role === "owner" || actor.role === "admin");
  const hidden = !copy && picked?.hidden_from_lists === true;
  return (
    <>
      {!onboarding && <PageHeader
        title={copy ? `Duplicate “${copy.original}”` : "New metric"}
        sub={copy
          ? "A new metric of yours with the same description. Values, Shares, Target Series and history stay with the original."
          : picked ? `Filled in from “${picked.name}” in the Metric Catalog. It’s your metric now: change anything, it won’t follow later catalog changes.` : "Name it and say how often it is reported. You can change everything afterwards."}
      />}
      <LimitNotes refusal={refusal} note={note} />
      {/* Keyed by where it starts from, so choosing an example starts the fields afresh from it. */}
      <MetricWizard
        onboarding={onboarding}
        key={copy ? `copy-${copy.duplicateOf}` : picked?.id ?? `blank-${initial.rating}-${initial.source}-${initial.way}-${nameFromAddress(sp.name)}`}
        once={randomUUID()}
        initial={initial}
        start={{ name: d.name || nameFromAddress(sp.name), description: d.description, calculationNote: d.calculation_note ?? "", unit: d.unit, unitPosition: d.unit_position, format: d.format, decimals: d.decimals, period: d.period, polarity: d.polarity, targetMin: d.target_min ?? null, targetMax: d.target_max ?? null, fromCatalogId: copy ? null : picked?.id ?? null, duplicateOf: copy?.duplicateOf ?? null }}
        data={{
          people: people.map((p) => ({ id: p.id, name: p.name, role: p.role, color: p.color })),
          submitters: people.filter((p) => (copy ? copy.submitters.includes(p.id) : p.id === viewer)).map((p) => p.id),
          viewer, askMe, outlook, feeds: demo ? [] : feeds, mayCreateFeeds, demo,
          templates: mayCreateFeeds ? feedTemplates().map(({ id, label, reads, needs, group, period, figures }) => ({ id, label, reads, needs, group, period, figures })) : [],
          formulas, totals, yearStart, today, choices,
          workflow: copy?.workflow ?? null, isCopy: Boolean(copy), hidden,
        }}
        ratingsAvailable={ratings.value !== false && ratings.value !== 0}
        ownerName={people.find((p) => p.id === viewer)?.name ?? ""}
        money={money} numberStyle={numberStyle} catalog={items} own={own} packs={packs} fit={fit}
        fromFile={!onboarding && !copy && mayUseMetricFile(actor) && !demo}
        moreOptions={
          <MoreOptions
            initial={{ unit: d.unit, unit_position: d.unit_position, decimals: d.decimals, submission_rule: d.submission_rule, aggregation: d.aggregation, sources: d.sources as string[], attainment_method: d.attainment_method ?? "", ask_note: d.ask_note ?? ASK_NOTE_DEFAULT }}
            sourceLabels={Object.fromEntries(SOURCES.filter((s) => offered(s.id)).map((s) => [s.id, s.label]))}
            attainmentLabels={ATTAINMENT_METHOD_LABEL}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <UnitSide />
              <UnitDecimals />
              <F label={PERIOD_VALUE_LABEL} hint={`${PERIOD_VALUE_HELP} ${FOLDING_NOTE}`}>
                <NativeSelect name="submission_rule" defaultValue={d.submission_rule} className="w-full">
                  {PERIOD_CHOICES.map((r) => <option key={r} value={r}>{RULE_LABEL[r]}. {RULE_HINT[r]}</option>)}
                </NativeSelect>
              </F>
              <F label={PERIODS_ADD_UP_LABEL} className="sm:col-span-2">
                <AggregationSelect
                  defaultValue={d.aggregation}
                  help={PERIODS_ADD_UP_HELP}
                  options={[
                    { value: "sum", label: "Sum: counts and amounts, such as revenue or deals" },
                    { value: "average", label: "Average: levels, such as a score or a delivery time" },
                    { value: "last", label: "Last value: stocks, such as a balance or headcount" },
                    { value: "none", label: "Does not combine: rates and ratios" },
                  ]}
                />
              </F>
              <F label="Sources" className="sm:col-span-2">
                <div className="flex flex-wrap gap-4">
                  {SOURCES.filter((s) => offered(s.id)).map((s) => (
                    <label key={s.id} className="flex items-center gap-2 text-sm max-sm:min-h-11">
                      <Checkbox name="sources" value={s.id} defaultChecked={(d.sources as SourceId[]).includes(s.id)} />
                      {s.label} {s.simulated && demo && <span className="text-xs text-muted-foreground">(played in the demo)</span>}
                    </label>
                  ))}
                  {/* A way without a box is a preview; a new Metric still takes it. */}
                  {(d.sources as SourceId[]).filter((s) => !offered(s)).map((s) => <input key={s} type="hidden" name="sources" value={s} />)}
                </div>
              </F>
              <AttainmentMethodField id="new-attainment" value={d.attainment_method} workspaceMethod={attainmentMethod} className="sm:col-span-2" />
              <AskNoteField id="new-ask-note" value={d.ask_note} className="sm:col-span-2" />
            </div>
            <div className="mt-4">
              {/* A copy starts shown, whatever its original is (spec 0119). */}
              <label className="flex min-h-11 items-center gap-3 sm:min-h-0">
                <NativeCheckbox name="hidden" value="1" defaultChecked={hidden} className="size-5 sm:size-4" aria-describedby="new-hidden-help" />
                <span>Hide from lists</span>
              </label>
              <p id="new-hidden-help" className="mt-1 max-w-prose text-xs text-muted-foreground">It stays out of lists and pickers and can still be used in calculated Metrics. You can change it on its page.</p>
            </div>
            <div className="mt-4 border-t border-[var(--border)] pt-4">
              <ExtraSettings kind="metric" choices={choices} copiedWorkflow={Boolean(copy?.workflow)} />
            </div>
          </MoreOptions>
        }
      />
    </>
  );
}

/** The prefilled duplicate, or null when the person may not duplicate that Metric. */
async function draftOrNull(id: number): Promise<MetricDraft | null> {
  if (!Number.isInteger(id)) return null;
  try {
    return await metricDraftFrom(await currentActor(), id);
  } catch (e) {
    if (e instanceof Forbidden) return null;
    throw e;
  }
}

function F({ label, hint, className, children }: { label: string; hint?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <Label className="mb-1.5 block">{label}</Label>
      {children}
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** The Workspace Limit on these pages (spec 0029): the refusal a new Metric would meet, said before the form is
 * filled in, or near the limit how many Metrics it holds of how many. */
function LimitNotes({ refusal, note }: { refusal: string | null; note: string | null }) {
  if (refusal) return <p role="alert" className="mb-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--muted)] p-4 text-sm">{refusal}</p>;
  if (note) return <p className="mb-4 text-sm text-[var(--foreground)]">This Workspace holds {note}. Archived Metrics are not counted.</p>;
  return null;
}
