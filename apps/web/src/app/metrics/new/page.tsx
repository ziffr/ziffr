import { NativeSelect } from "@/components/ui/native-select";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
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
import { newMetricRefusal } from "@ziffr/core/workspace-limits";
import { metricsOfLimit, nearLimitNote } from "@ziffr/core/workspace-usage";
import { PageHeader } from "@/components/page-header";
import { FormPage } from "@/components/page-templates";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { POLARITY_LABEL, RULE_LABEL } from "@ziffr/core/format";
import type { CatalogMetric, MetricDescription, Polarity, SourceId, SubmissionRule } from "@ziffr/core/types";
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
import { formulaChoices } from "@ziffr/core/derived-metrics";
import { workspaceProfile } from "@ziffr/core/workspace-settings";
import { INDUSTRY_LABEL } from "@ziffr/core/workspace-profile";
import { PeriodOptions } from "@/components/period-options";
import { teamsOffered } from "@ziffr/core/teams-api";
import { AggregationSelect } from "./aggregation-field";
import { FOLDING_NOTE, PERIOD_VALUE_HELP, PERIOD_VALUE_LABEL, PERIODS_ADD_UP_HELP, PERIODS_ADD_UP_LABEL } from "@/lib/period-words";
import { featureAccess } from "@ziffr/core/feature-access";
import { RatingForm } from "./rating/rating-form";
import { whatsAppPreviewOn } from "@ziffr/core/whatsapp-connection";

const RULE_HINT: Record<SubmissionRule, string> = {
  reject: "The first value is final, for numbers that must not change once given.",
  overwrite: "Good for figures reported again in full: the latest report wins.",
  add: "Good for counts reported in pieces (“3 deals”, then “2 more”).",
  keep_both: "Every value is stored; the period shows the newest. Nothing is added or averaged.",
};

const BLANK: MetricDescription = {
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
  // "Add up Metrics", within "Calculated from other Metrics": a Total, which keeps a list instead of a formula.
  if (sp.derived && sp.add && !picked && !copy) {
    const [choices, refusal, yearStart, today] = await Promise.all([totalChoices(await currentActor()), newMetricRefusal(await currentActor()), getYearStart(), getToday()]);
    return (
      <FormPage trail={<Breadcrumb><BreadcrumbList><BreadcrumbItem><BreadcrumbLink render={<Link href="/metrics/new" />}>New metric</BreadcrumbLink></BreadcrumbItem><BreadcrumbSeparator /><BreadcrumbItem><BreadcrumbPage>New total</BreadcrumbPage></BreadcrumbItem></BreadcrumbList></Breadcrumb>} title="New total" sub="A sum over a list of Metrics, such as the commit of every salesperson. The list can change; past totals stay.">        <KindSwitch calculated />
        <CalculatedAs total />
        <LimitNotes refusal={refusal} note={note} />
        <TotalForm choices={choices} yearStart={yearStart} today={today} />
      </FormPage>
    );
  }
  // "Calculated from other Metrics": a Derived Metric, which takes a formula instead of values and Sources.
  if (sp.derived && !picked && !copy) {
    const [choices, refusal] = await Promise.all([formulaChoices(await currentActor()), newMetricRefusal(await currentActor())]);
    return (
      <FormPage trail={<Breadcrumb><BreadcrumbList><BreadcrumbItem><BreadcrumbLink render={<Link href="/metrics/new" />}>New metric</BreadcrumbLink></BreadcrumbItem><BreadcrumbSeparator /><BreadcrumbItem><BreadcrumbPage>New calculated metric</BreadcrumbPage></BreadcrumbItem></BreadcrumbList></Breadcrumb>} title="New calculated metric" sub="A number worked out from other Metrics, such as a margin or the change since last week. Nobody is asked for its values.">        <KindSwitch calculated />
        <CalculatedAs />
        <LimitNotes refusal={refusal} note={note} />
        <DerivedForm choices={choices} />
      </FormPage>
    );
  }
  // "Rating" in the Format list (spec 0122): the same page with the Rating fields. The plan only decides the message; the core refuses again.
  if (sp.rating && !picked && !copy) {
    const ratingActor = await currentActor();
    const [access, refusal, profiles, viewer] = await Promise.all([featureAccess(ratingActor, "goals_ratings"), newMetricRefusal(ratingActor), getProfiles(), viewerId()]);
    return (
      <>
        <PageHeader title="New metric" sub="Name it and say how often it is reported. You can change everything afterwards." />
        <KindSwitch />
        <LimitNotes refusal={refusal} note={note} />
        <RatingForm available={access.value !== false && access.value !== 0} defaultName={String(sp.name ?? "").slice(0, 120)} people={profiles.map((p) => ({ id: p.id, name: p.name, role: p.role, color: p.color }))} viewer={viewer} />
      </>
    );
  }
  // A new Metric takes values every way Ziffr knows (web form, email, Slack), so each submitter can use what suits
  // them; a duplicate keeps its original's. The owner can narrow it here or later on the Metric's Description tab.
  const actor = await currentActor();
  const [people, viewer, demo, profile, numberStyle, attainmentMethod, refusal, allMetrics] = await Promise.all([getProfiles(), viewerId(), isDemo(), workspaceProfile(actor), getNumberStyle(), getAttainmentMethod(), newMetricRefusal(actor), getMetrics()]);
  // The suggestions while typing: Metrics the person sees (the same visibility as their Metrics list), the entries of
  // Packs added to the Workspace (only for those who may add a Pack; the core decides again) and the catalog. Only
  // names, slugs and the few fields a suggestion shows go to the browser.
  const seen = await visibleMetricIds(viewer, allMetrics);
  const own = allMetrics.filter((m) => !isArchived(m) && seen.has(m.id)).slice(0, 2000).map((m) => ({ slug: m.slug, name: m.name }));
  const packs = mayAddPack(actor) ? (await packMetricChoices(actor).catch(() => [])).flatMap((p) => p.entries.filter((e) => e.onePer === null).map((e) => ({ installId: p.installId, pack: p.name, key: e.key, name: e.name, period: e.period, unit: e.unit }))) : [];
  const fit = profile.industry ? { industry: profile.industry, segment: profile.segment, label: INDUSTRY_LABEL[profile.industry] } : null;
  // A new money Metric starts with the unit of the Workspace Profile's currency (spec 0022), one from the catalog too.
  const money = moneyUnit(profile.currency);
  const d: MetricDescription = copy ?? (picked ? { ...picked, ...(picked.format === "currency" ? money : {}), sources: BLANK.sources, attainment_method: null } : BLANK);
  const submitterNames = people.filter((p) => (copy ? copy.submitters.includes(p.id) : p.id === viewer)).map((p) => (p.id === viewer ? "You" : p.name.split(" ")[0]));
  return (
    <>
      {copy && <Link href={`/metrics`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground max-sm:min-h-11"><ArrowLeft className="size-4" /> Metrics</Link>}
      <PageHeader
        title={copy ? `Duplicate “${copy.original}”` : "New metric"}
        sub={copy
          ? "A new metric of yours with the same description. Values, Shares, Target Series and history stay with the original."
          : picked ? `Filled in from “${picked.name}” in the Metric Catalog. It’s your metric now: change anything, it won’t follow later catalog changes.` : "Name it and say how often it is reported. You can change everything afterwards."}
      />
      {!copy && <KindSwitch />}
      {/* A quiet line, not a card: many Metrics at once, for an Owner or Admin only (spec 0115). */}
      {!copy && mayUseMetricFile(actor) && !demo && <p className="mb-4 text-sm text-muted-foreground">Many at once? <Link href="/metrics/new/from-file" className="inline-flex min-h-11 items-center underline sm:min-h-0">Create them from a file</Link></p>}
      <LimitNotes refusal={refusal} note={note} />
      {/* Keyed by the chosen example, so choosing one starts the fields afresh from it. */}
      <form key={copy ? `copy-${copy.duplicateOf}` : picked?.id ?? "blank"} action={createMetric} className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <input type="hidden" name="from_catalog_id" value={copy ? "" : picked?.id ?? ""} />
        <input type="hidden" name="duplicate_of" value={copy?.duplicateOf ?? ""} />
        <UnitProvider format={d.format} unit={d.unit} unitPosition={d.unit_position} decimals={d.decimals} money={money} numberStyle={numberStyle} maxDecimals={4} idPrefix="new">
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
                <NativeSelect name="period" defaultValue={d.period} className="w-full">
                  <PeriodOptions />
                </NativeSelect>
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

          <Group title="Who sends it" summary={submitterNames.length ? submitterNames.join(", ") : "Nobody yet"}>
            <div className="grid gap-4">
              <F label="Who submits" hint="Each gets a form link for this metric, and a first request for the value by chat or mail.">
                <div className="flex flex-wrap gap-4">
                  {people.map((p) => (
                    <label key={p.id} className="flex items-center gap-2 text-sm max-sm:min-h-11">
                      <Checkbox name="submitters" value={p.id} defaultChecked={copy ? copy.submitters.includes(p.id) : p.id === viewer} />
                      <span className="size-2.5 rounded-full" style={{ background: p.color }} />
                      {p.name.split(" ")[0]} <span className="text-xs text-muted-foreground">{p.role}</span>
                    </label>
                  ))}
                </div>
              </F>
              {copy?.workflow && (
                <F label="Workflow" hint="The path its values take each period, as for the original.">
                  <label className="flex items-center gap-2 text-sm max-sm:min-h-11">
                    <Checkbox name="workflow_id" value={String(copy.workflow.id)} defaultChecked />
                    {copy.workflow.name}
                  </label>
                </F>
              )}
            </div>
          </Group>

          <Group title="Description" summary={d.description ? d.description.slice(0, 60) : "None yet: what it is, how it is defined, other names"} open={Boolean(d.description || d.calculation_note)}>
            <div className="grid gap-4">
              <F label="Description"><Textarea name="description" defaultValue={d.description} rows={2} placeholder="What is it, and why does it matter?" /></F>
              <CalculationNoteField id="new-calc" defaultValue={d.calculation_note} />
              <OtherNamesField id="new-other-names" />
            </div>
          </Group>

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
                  {(Object.keys(RULE_LABEL) as SubmissionRule[]).map((r) => <option key={r} value={r}>{RULE_LABEL[r]}. {RULE_HINT[r]}</option>)}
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
          </MoreOptions>

          {/* The same switch and words as under "Calculated" (spec 0119); a copy starts shown, whatever its original is. */}
          <Section title="In lists">
            <label className="flex min-h-11 items-center gap-3 sm:min-h-0">
              <NativeCheckbox name="hidden" value="1" className="size-5 sm:size-4" aria-describedby="new-hidden-help" />
              <span>Hide from lists</span>
            </label>
            <p id="new-hidden-help" className="mt-1 max-w-prose text-xs text-muted-foreground">It stays out of lists and pickers and can still be used in calculated Metrics. You can change it on its page.</p>
          </Section>
        </div>
        </UnitProvider>
        <aside className="space-y-3 lg:sticky lg:top-20 lg:self-start">
          <div className="stock rounded-[var(--radius-card)] p-4 text-sm">
            <div className="font-medium">Owner</div>
            <p className="mt-1 text-muted-foreground">You ({people.find((p) => p.id === viewer)?.name}). The owner keeps the description up to date and accepts corrections to its values.</p>
          </div>
          <Button type="submit" size="lg" className="w-full">{copy ? "Create duplicate" : "Create metric"}</Button>
          <Link href="/metrics" className={buttonVariants({ variant: "ghost", className: "w-full" })}>Cancel</Link>
        </aside>
      </form>
    </>
  );
}

/** The kind of Metric as a switch: reported by people, or calculated from others (a Derived Metric or a Total). */
function KindSwitch({ calculated = false }: { calculated?: boolean }) {
  const seg = (on: boolean) => `inline-flex min-h-11 flex-1 items-center justify-center rounded-[var(--radius-control)] px-4 text-sm no-underline sm:min-h-9 sm:flex-none ${on ? "bg-background font-medium shadow-sm" : "text-muted-foreground hover:text-foreground"}`;
  return (
    <nav aria-label="Kind of Metric" className="mb-4 inline-flex w-full gap-1 rounded-[var(--radius-card)] bg-muted p-1 sm:w-auto">
      <Link href="/metrics/new" aria-current={!calculated ? "page" : undefined} className={seg(!calculated)}>Reported by people</Link>
      <Link href="/metrics/new?derived=1" aria-current={calculated ? "page" : undefined} className={seg(calculated)}>Calculated</Link>
    </nav>
  );
}

/** A group of the form that starts closed and says its current setting beside its title. */
function Group({ title, summary, open = false, children }: { title: string; summary: string; open?: boolean; children: React.ReactNode }) {
  return (
    <details open={open} className="stock group rounded-[var(--radius-card)] p-5">
      <summary className="cursor-pointer font-medium marker:text-muted-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">
        {title}
        <span className="ml-2 text-sm font-normal text-muted-foreground">{summary}</span>
      </summary>
      <div className="mt-4">{children}</div>
    </details>
  );
}

/** The two ways a Metric is calculated from others: a formula, or a list it adds up. */
function CalculatedAs({ total = false }: { total?: boolean }) {
  const tab = (on: boolean) => `inline-flex min-h-11 items-center rounded-[var(--radius-control)] px-3 no-underline sm:min-h-9 ${on ? "stock font-medium" : "text-muted-foreground hover:bg-muted"}`;
  return (
    <nav aria-label="How it is calculated" className="mb-4 flex flex-wrap gap-1 text-sm">
      <Link href="/metrics/new?derived=1" aria-current={!total ? "true" : undefined} className={tab(!total)}>A formula</Link>
      <Link href="/metrics/new?derived=1&add=1" aria-current={total ? "true" : undefined} className={tab(total)}>Add up Metrics</Link>
    </nav>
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
