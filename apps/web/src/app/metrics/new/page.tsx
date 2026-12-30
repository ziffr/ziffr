import { NativeSelect } from "@/components/ui/native-select";
import { FoldGroup } from "@/components/fold-group";
import { WhoSendsIt } from "./who-sends-it";
import { PeriodField, PeriodProvider } from "./period";
import { feedChoices } from "@ziffr/core/feeds";
import { feedTemplates } from "@ziffr/core/feed-template-download";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { metricCatalog } from "@ziffr/core/page-data";
import { metricDraftFrom, type MetricDraft } from "@ziffr/core/metrics";
import { can, Forbidden } from "@ziffr/core/actor";
import { mayUseMetricFile } from "@ziffr/core/metrics-from-file-may";
import { getMetrics, getNumberStyle, getProfiles, getAttainmentMethod, getYearStart, getToday } from "@/lib/data";
import { moneyUnit } from "@ziffr/core/units";
import { AttainmentMethodField } from "../attainment-method-field";
import { UnitDecimals, UnitExample, UnitFormat, UnitInput, UnitProvider, UnitSide } from "../unit-fields";
import { ATTAINMENT_METHOD_LABEL } from "@ziffr/core/attainment-method";
import { MoreOptions } from "./more-options";
import { currentActor, viewerId } from "@/lib/viewer";
import { visibleMetricIds } from "@/lib/access";
import { isArchived } from "@ziffr/core/metric-row";
import { mayAddPack } from "@ziffr/core/packs";
import { packMetricChoices } from "@ziffr/core/pack-pick";
import { createMetric } from "@/app/actions";
import { CreateForm } from "./create-form";
import { ExtraDetails } from "./extra-details";
import { extraChoices } from "./extra-choices";
import { ExtraSettings } from "./extra-settings";
import { newMetricRefusal } from "@ziffr/core/workspace-limits";
import { metricsOfLimit, nearLimitNote } from "@ziffr/core/workspace-usage";
import { PageHeader } from "@/components/page-header";
import { FormPage } from "@/components/page-templates";
import { buttonVariants } from "@/components/ui/button";
import { PendingButton } from "@/components/pending-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { POLARITY_LABEL, RULE_LABEL } from "@ziffr/core/format";
import type { CatalogMetric, MetricDescription, PeriodChoice, Polarity, SourceId } from "@ziffr/core/types";
import { PERIOD_CHOICES } from "@ziffr/core/metric-choices";
import { SOURCES } from "@/sources";
import { isDemo } from "@/lib/auth";
import { NameField } from "../name-field";
import { CalculationNoteField } from "../calculation-note-field";
import { OtherNamesField } from "../other-names-field";
import { AskNoteField } from "../ask-note-field";
import { ASK_NOTE_DEFAULT } from "@ziffr/core/ask-note";
import { NameStart } from "./name-start";
import { DerivedForm } from "./derived-form";
import { TotalForm } from "./total-form";
import { totalChoices } from "@ziffr/core/total-page";
import { CalculatedTabs } from "./calculated-tabs";
import { formulaChoices } from "@ziffr/core/derived-metrics";
import { workspaceProfile } from "@ziffr/core/workspace-settings";
import { INDUSTRY_LABEL } from "@ziffr/core/workspace-profile";
import { teamsOffered } from "@ziffr/core/teams-api";
import { AggregationSelect } from "./aggregation-field";
import { FOLDING_NOTE, PERIOD_VALUE_HELP, PERIOD_VALUE_LABEL, PERIODS_ADD_UP_HELP, PERIODS_ADD_UP_LABEL } from "@/lib/period-words";
import { featureAccess } from "@ziffr/core/feature-access";
import { RatingForm } from "./rating/rating-form";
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

export default async function NewMetricPage({ searchParams }: { searchParams: Promise<{ catalog?: string; scratch?: string; copy?: string; derived?: string; add?: string; rating?: string; name?: string }> }) {
  const sp = await searchParams;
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
  // "Calculated from other Metrics": one page, two ways (Formula, Total). A formula makes a Derived Metric, which takes a formula instead of values and
  // Sources; "Add up a group" makes a Total, which keeps a list instead (`?add=1` opens that one). Both forms stay mounted, so what is typed survives a switch.
  if (sp.derived && !picked && !copy) {
    const calcActor = await currentActor();
    const [formulas, totals, refusal, yearStart, today] = await Promise.all([formulaChoices(calcActor), totalChoices(calcActor), newMetricRefusal(calcActor), getYearStart(), getToday()]);
    const choices = await extraChoices(calcActor);
    return (
      <FormPage title="New calculated metric" sub="Worked out from other Metrics. Nobody is asked for its values.">
        <LimitNotes refusal={refusal} note={note} />
        <CalculatedTabs initial={sp.add ? "total" : "formula"} formula={<DerivedForm choices={formulas} once={randomUUID()} extra={<ExtraDetails kind="calculated" choices={choices} />} />} total={<TotalForm choices={totals} yearStart={yearStart} today={today} extra={<ExtraDetails kind="total" choices={choices} />} />} />
      </FormPage>
    );
  }
  // "Rating" in the Format list (spec 0122): the same page with the Rating fields. The plan only decides the message; the core refuses again.
  if (sp.rating && !picked && !copy) {
    const ratingActor = await currentActor();
    const [access, refusal, profiles, viewer] = await Promise.all([featureAccess(ratingActor, "goals_ratings"), newMetricRefusal(ratingActor), getProfiles(), viewerId()]);
    const choices = await extraChoices(ratingActor);
    return (
      <>
        <PageHeader title="New metric" sub="Name it and say how often it is reported. You can change everything afterwards." />
        <LimitNotes refusal={refusal} note={note} />
        <RatingForm available={access.value !== false && access.value !== 0} defaultName={String(sp.name ?? "").slice(0, 120)} people={profiles.map((p) => ({ id: p.id, name: p.name, role: p.role, color: p.color }))} viewer={viewer} extra={<ExtraDetails kind="rating" choices={choices} />} />
      </>
    );
  }
  // A new Metric takes values every way Ziffr knows (web form, email, Slack), so each submitter can use what suits
  // them; a duplicate keeps its original's. The owner can narrow it here or later on the Metric's Description tab.
  const actor = await currentActor();
  const [people, viewer, demo, profile, numberStyle, attainmentMethod, refusal, allMetrics, feeds] = await Promise.all([getProfiles(), viewerId(), isDemo(), workspaceProfile(actor), getNumberStyle(), getAttainmentMethod(), newMetricRefusal(actor), getMetrics(), feedChoices(actor)]);
  const choices = await extraChoices(actor);
  // The suggestions while typing: Metrics the person sees (the same visibility as their Metrics list), the entries of
  // Packs added to the Workspace (only for those who may add a Pack; the core decides again) and the catalog. Only
  // names, slugs and the few fields a suggestion shows go to the browser.
  const seen = await visibleMetricIds(viewer, allMetrics);
  const own = allMetrics.filter((m) => !isArchived(m) && seen.has(m.id)).slice(0, 2000).map((m) => ({ slug: m.slug, name: m.name }));
  const packs = mayAddPack(actor) ? (await packMetricChoices(actor).catch(() => [])).flatMap((p) => p.entries.filter((e) => e.onePer === null).map((e) => ({ installId: p.installId, pack: p.name, key: e.key, name: e.name, period: e.period, unit: e.unit }))) : [];
  const fit = profile.industry ? { industry: profile.industry, segment: profile.segment, label: INDUSTRY_LABEL[profile.industry] } : null;
  // A new money Metric starts with the unit of the Workspace Profile's currency (spec 0022), one from the catalog too.
  const money = moneyUnit(profile.currency);
  const d: Start = copy ?? (picked ? { ...picked, ...(picked.format === "currency" ? money : {}), sources: BLANK.sources, attainment_method: null, ask_note: picked.ask_note ?? undefined } : BLANK);
  return (
    <>
      <PageHeader
        title={copy ? `Duplicate “${copy.original}”` : "New metric"}
        sub={copy
          ? "A new metric of yours with the same description. Values, Shares, Target Series and history stay with the original."
          : picked ? `Filled in from “${picked.name}” in the Metric Catalog. It’s your metric now: change anything, it won’t follow later catalog changes.` : "Name it and say how often it is reported. You can change everything afterwards."}
      />
      {/* A quiet line, not a card: many Metrics at once, for an Owner or Admin only (spec 0115). */}
      {!copy && mayUseMetricFile(actor) && !demo && <p className="mb-4 text-sm text-muted-foreground">Many at once? <Link href="/metrics/new/from-file" className="inline-flex min-h-11 items-center underline sm:min-h-0">Create them from a file</Link></p>}
      <LimitNotes refusal={refusal} note={note} />
      {/* Keyed by the chosen example, so choosing one starts the fields afresh from it. */}
      <CreateForm key={copy ? `copy-${copy.duplicateOf}` : picked?.id ?? "blank"} action={createMetric} className="space-y-6">
        {/* One press, one Metric (lib/once). */}
        <input type="hidden" name="once" value={randomUUID()} />
        <input type="hidden" name="from_catalog_id" value={copy ? "" : picked?.id ?? ""} />
        <input type="hidden" name="duplicate_of" value={copy?.duplicateOf ?? ""} />
        {/* The one place for the actions, as on the Calculated page: the Owner is a line under it, not a second column. */}
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <PendingButton className="max-sm:min-h-11">{copy ? "Create duplicate" : "Create metric"}</PendingButton>
            <Link href="/metrics" className={buttonVariants({ variant: "ghost", className: "max-sm:min-h-11" })}>Cancel</Link>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">Owner: you ({people.find((p) => p.id === viewer)?.name}). The owner keeps the description up to date and accepts corrections to its values.</p>
        </div>
        <UnitProvider format={d.format} unit={d.unit} unitPosition={d.unit_position} decimals={d.decimals} money={money} numberStyle={numberStyle} maxDecimals={4} idPrefix="new">
        <PeriodProvider initial={d.period}>
        <div className="space-y-4">
          <Section title="What do you want to follow?">
            <div className="grid gap-4 sm:grid-cols-2">
              <F label="Name" className="sm:col-span-2">
                {copy
                  ? <NameField defaultValue={d.name} placeholder="e.g. Customer satisfaction" />
                  : <NameStart defaultValue={d.name} items={items} own={own} packs={packs} fit={fit} money={money} numberStyle={numberStyle} />}
              </F>
              <UnitFormat withRating={!copy} />
              <UnitInput />
              <UnitExample className="-mt-2 text-xs text-muted-foreground sm:col-span-2" />
              <F label="How often" hint="One value per period.">
                <PeriodField />
              </F>
              <F label="Which way is good">
                <NativeSelect name="polarity" defaultValue={d.polarity} className="w-full">
                  {(Object.keys(POLARITY_LABEL) as Polarity[]).map((p) => <option key={p} value={p}>{POLARITY_LABEL[p]}</option>)}
                </NativeSelect>
              </F>
              <F label="Target from (optional)"><Input name="target_min" type="number" step="any" defaultValue={d.target_min ?? ""} /></F>
              <F label="Target to (optional)"><Input name="target_max" type="number" step="any" defaultValue={d.target_max ?? ""} /></F>
            </div>
          </Section>

          <WhoSendsIt
            people={people.map((p) => ({ id: p.id, name: p.name, role: p.role, color: p.color }))}
            initial={people.filter((p) => (copy ? copy.submitters.includes(p.id) : p.id === viewer)).map((p) => p.id)}
            viewer={viewer}
            feeds={feeds}
            mayCreateFeeds={!demo && (actor.role === "owner" || actor.role === "admin")}
            templates={!demo && (actor.role === "owner" || actor.role === "admin") ? feedTemplates().map(({ id, label, reads, needs, group, period, figures }) => ({ id, label, reads, needs, group, period, figures })) : []}
          >
            {copy?.workflow && (
              <F label="Workflow" hint="The path its values take each period, as for the original.">
                <label className="flex items-center gap-2 text-sm max-sm:min-h-11">
                  <Checkbox name="workflow_id" value={String(copy.workflow.id)} defaultChecked />
                  {copy.workflow.name}
                </label>
              </F>
            )}
          </WhoSendsIt>

          <FoldGroup title="Description" summary={d.description ? d.description.slice(0, 60) : "None yet: what it is, how it is defined, other names"} open={Boolean(d.description || d.calculation_note)}>
            <div className="grid gap-4">
              <F label="Description"><Textarea name="description" defaultValue={d.description} rows={2} placeholder="What is it, and why does it matter?" /></F>
              <CalculationNoteField id="new-calc" defaultValue={d.calculation_note} />
              <OtherNamesField id="new-other-names" />
            </div>
          </FoldGroup>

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
            <div className="mt-4 border-t border-[var(--border)] pt-4">
              <ExtraSettings kind="metric" choices={choices} copiedWorkflow={Boolean(copy?.workflow)} />
            </div>
          </MoreOptions>

          {/* The same switch and words as under "Calculated" (spec 0119); a copy starts shown, whatever its original is. */}
          <Section title="In lists">
            <label className="flex min-h-11 items-center gap-3 sm:min-h-0">
              <NativeCheckbox name="hidden" value="1" defaultChecked={!copy && picked?.hidden_from_lists === true} className="size-5 sm:size-4" aria-describedby="new-hidden-help" />
              <span>Hide from lists</span>
            </label>
            <p id="new-hidden-help" className="mt-1 max-w-prose text-xs text-muted-foreground">It stays out of lists and pickers and can still be used in calculated Metrics. You can change it on its page.</p>
          </Section>
        </div>
        </PeriodProvider>
        </UnitProvider>
      </CreateForm>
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

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="stock rounded-[var(--radius-card)] p-5">
      <h2 className="mb-4 font-medium">{title}</h2>
      {children}
    </section>
  );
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
