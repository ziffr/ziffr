import { NativeSelect } from "@/components/ui/native-select";
import { Checkbox } from "@/components/ui/checkbox";
import Link from "next/link";
import { FromAPackCard } from "@/components/from-a-pack";
import { notFound } from "next/navigation";
import { ArrowLeft, BookOpen, PenLine, Sigma } from "lucide-react";
import { metricCatalog } from "@ziffr/core/page-data";
import { metricDraftFrom, type MetricDraft } from "@ziffr/core/metrics";
import { can, Forbidden } from "@ziffr/core/actor";
import { getNumberStyle, getProfiles, getAttainmentMethod, getYearStart, getToday } from "@/lib/data";
import { moneyUnit } from "@ziffr/core/units";
import { AttainmentMethodField } from "../attainment-method-field";
import { UnitDecimals, UnitExample, UnitFormat, UnitInput, UnitProvider, UnitSide } from "../unit-fields";
import { ATTAINMENT_METHOD_LABEL } from "@ziffr/core/attainment-method";
import { MoreOptions } from "./more-options";
import { currentActor, viewerId } from "@/lib/viewer";
import { createMetric } from "@/app/actions";
import { newMetricRefusal } from "@ziffr/core/workspace-limits";
import { metricsOfLimit, nearLimitNote } from "@ziffr/core/workspace-usage";
import { PageHeader } from "@/components/page-header";
import { FormPage, ListPage } from "@/components/page-templates";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { POLARITY_LABEL, RULE_LABEL } from "@ziffr/core/format";
import type { CatalogMetric, MetricDescription, Period, Polarity, SourceId, SubmissionRule } from "@ziffr/core/types";
import { SOURCES } from "@/sources";
import { isDemo } from "@/lib/auth";
import { NameField } from "../name-field";
import { CalculationNoteField } from "../calculation-note-field";
import { OtherNamesField } from "../other-names-field";
import { AskNoteField } from "../ask-note-field";
import { ASK_NOTE_DEFAULT } from "@ziffr/core/ask-note";
import { CatalogBrowser } from "./catalog-browser";
import { DesktopOnly } from "@/components/desktop-only";
import { DerivedForm } from "./derived-form";
import { TotalForm } from "./total-form";
import { totalChoices } from "@ziffr/core/total-page";
import { formulaChoices } from "@ziffr/core/derived-metrics";
import { workspaceProfile } from "@ziffr/core/workspace-settings";
import { INDUSTRY_LABEL } from "@ziffr/core/workspace-profile";
import { PERIOD_LABEL } from "@ziffr/core/periods";
import { teamsPreview } from "@ziffr/core/teams-api";

const RULE_HINT: Record<SubmissionRule, string> = {
  reject: "The first value for a period is final.",
  overwrite: "Good for figures reported again in full: the latest report wins.",
  add: "Good for counts reported in pieces (“3 deals”, then “2 more”).",
  keep_both: "Good for repeated measurements, e.g. weight twice a day.",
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
  sources: ["web_form", "mail", "slack", "teams", "telegram", "api"],
  attainment_method: null,
};


export default async function NewMetricPage({ searchParams }: { searchParams: Promise<{ catalog?: string; scratch?: string; copy?: string; derived?: string; add?: string }> }) {
  const sp = await searchParams;
  // The Metric Catalog and the form are for people who may create; the core refuses a Guest too.
  if (!can(await currentActor(), "create")) notFound();
  const items = (await metricCatalog(await currentActor())) as unknown as CatalogMetric[];
  const picked = sp.catalog ? items.find((c) => c.id === Number(sp.catalog)) : undefined;
  // A duplicate starts from a Metric the person sees; the core refuses Guests and Metrics hidden from them.
  const copy = sp.copy ? await draftOrNull(Number(sp.copy)) : null;
  if (sp.copy && !copy) notFound();

  // Near the Workspace Limit, everyone sees how many it holds of how many (spec 0029), on the Catalog and the form.
  const note = nearLimitNote(await metricsOfLimit(await currentActor()));
  // "Add up Metrics", within "Calculated from other Metrics": a Total, which keeps a list instead of a formula.
  if (sp.derived && sp.add && !picked && !copy) {
    const [choices, refusal, yearStart, today] = await Promise.all([totalChoices(await currentActor()), newMetricRefusal(await currentActor()), getYearStart(), getToday()]);
    return (
      <FormPage trail={<Breadcrumb><BreadcrumbList><BreadcrumbItem><BreadcrumbLink render={<Link href="/metrics/new" />}>Metric Catalog</BreadcrumbLink></BreadcrumbItem><BreadcrumbSeparator /><BreadcrumbItem><BreadcrumbPage>New total</BreadcrumbPage></BreadcrumbItem></BreadcrumbList></Breadcrumb>} title="New total" sub="A sum over a list of Metrics, such as the commit of every salesperson. The list can change; past totals stay.">        <CalculatedAs total />
        <DesktopOnly path="/metrics/new" />
        <LimitNotes refusal={refusal} note={note} />
        <TotalForm choices={choices} yearStart={yearStart} today={today} />
      </FormPage>
    );
  }
  // "Calculated from other Metrics": a Derived Metric, which takes a formula instead of values and Sources.
  if (sp.derived && !picked && !copy) {
    const [choices, refusal] = await Promise.all([formulaChoices(await currentActor()), newMetricRefusal(await currentActor())]);
    return (
      <FormPage trail={<Breadcrumb><BreadcrumbList><BreadcrumbItem><BreadcrumbLink render={<Link href="/metrics/new" />}>Metric Catalog</BreadcrumbLink></BreadcrumbItem><BreadcrumbSeparator /><BreadcrumbItem><BreadcrumbPage>New calculated metric</BreadcrumbPage></BreadcrumbItem></BreadcrumbList></Breadcrumb>} title="New calculated metric" sub="A number worked out from other Metrics, such as a margin or the change since last week. Nobody is asked for its values.">        <CalculatedAs />
        <DesktopOnly path="/metrics/new" />
        <LimitNotes refusal={refusal} note={note} />
        <DerivedForm choices={choices} />
      </FormPage>
    );
  }
  if (!picked && !sp.scratch && !copy) {
    // The Workspace Profile's industry and segment suggest Metrics; only these two keys go to the browser.
    const [profile, numberStyle, refusal] = await Promise.all([workspaceProfile(await currentActor()), getNumberStyle(), newMetricRefusal(await currentActor())]);
    const fit = profile.industry ? { industry: profile.industry, segment: profile.segment, label: INDUSTRY_LABEL[profile.industry] } : null;
    return (
      <ListPage title="New metric" sub="Start from the Metric Catalog, or describe one from scratch. You can change everything afterwards.">
        <DesktopOnly path="/metrics/new" />
        <LimitNotes refusal={refusal} note={note} />
        <Link href="/metrics/new?scratch=1" className="flex items-center gap-3 rounded-[var(--radius-card)] border border-dashed border-[var(--border)] p-4 hover:bg-muted/40">
          <PenLine className="size-5 text-muted-foreground" />
          <div>
            <div className="font-medium">Start from scratch</div>
            <div className="text-xs text-muted-foreground">Describe every dimension yourself.</div>
          </div>
        </Link>
        <FromAPackCard />
        <Link href="/metrics/new?derived=1" className="flex items-center gap-3 rounded-[var(--radius-card)] border border-dashed border-[var(--border)] p-4 hover:bg-muted/40">
          <Sigma className="size-5 text-muted-foreground" />
          <div>
            <div className="font-medium">Calculated from other Metrics</div>
            <div className="text-xs text-muted-foreground">A formula over Metrics you already have, such as a margin, or a total that adds a list of them up.</div>
          </div>
        </Link>
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-muted-foreground"><BookOpen className="size-4" /> Metric Catalog</h2>
        <CatalogBrowser items={items} fit={fit} money={moneyUnit(profile.currency)} numberStyle={numberStyle} />
      </ListPage>
    );
  }

  // A new Metric takes values every way Ziffr knows (web form, email, Slack), so each submitter can use what suits
  // them; a duplicate keeps its original's. The owner can narrow it here or later on the Metric's Description tab.
  const [people, viewer, demo, profile, numberStyle, attainmentMethod, refusal] = await Promise.all([getProfiles(), viewerId(), isDemo(), workspaceProfile(await currentActor()), getNumberStyle(), getAttainmentMethod(), newMetricRefusal(await currentActor())]);
  // A new money Metric starts with the unit of the Workspace Profile's currency (spec 0022), one from the catalog too.
  const money = moneyUnit(profile.currency);
  const d: MetricDescription = copy ?? (picked ? { ...picked, ...(picked.format === "currency" ? money : {}), sources: BLANK.sources, attainment_method: null } : BLANK);
  return (
    <>
      {copy
        ? <Link href={`/metrics`} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground max-sm:min-h-11"><ArrowLeft className="size-4" /> Metrics</Link>
        : <Link href="/metrics/new" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground max-sm:min-h-11"><ArrowLeft className="size-4" /> Catalog</Link>}
      <PageHeader
        title={copy ? `Duplicate “${copy.original}”` : picked ? `New metric from “${picked.name}”` : "New metric"}
        sub={copy
          ? "A new metric of yours with the same description. Values, Shares, Target Series and history stay with the original."
          : picked ? "Copied from the Metric Catalog. It’s your metric now: change anything, it won’t follow later catalog changes." : "Describe the metric before anyone can report values for it."}
      />
      <DesktopOnly path="/metrics/new" />
      <LimitNotes refusal={refusal} note={note} />
      <form action={createMetric} className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <input type="hidden" name="from_catalog_id" value={copy ? "" : picked?.id ?? ""} />
        <input type="hidden" name="duplicate_of" value={copy?.duplicateOf ?? ""} />
        <UnitProvider format={d.format} unit={d.unit} unitPosition={d.unit_position} decimals={d.decimals} money={money} numberStyle={numberStyle} maxDecimals={4} idPrefix="new">
        <div className="space-y-6">
          <Section title="What is it?">
            <div className="grid gap-4 sm:grid-cols-2">
              <F label="Name" className="sm:col-span-2"><NameField defaultValue={d.name} placeholder="e.g. Customer satisfaction" /></F>
              <F label="Description" className="sm:col-span-2"><Textarea name="description" defaultValue={d.description} rows={2} placeholder="What is it, and why does it matter?" /></F>
              <CalculationNoteField id="new-calc" defaultValue={d.calculation_note} className="sm:col-span-2" />
              <OtherNamesField id="new-other-names" className="sm:col-span-2" />
              <UnitFormat />
              <UnitInput />
              <UnitExample className="-mt-2 text-xs text-muted-foreground sm:col-span-2" />
            </div>
          </Section>

          <Section title="How do values arrive?">
            <div className="grid gap-4 sm:grid-cols-2">
              <F label="Period" hint="One value per period.">
                <NativeSelect name="period" defaultValue={d.period} className="w-full">
                  {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => <option key={p} value={p}>{PERIOD_LABEL[p]}</option>)}
                </NativeSelect>
              </F>
              <F label="Who submits" hint="Each gets a personal form link for this metric, and a first request for the value by chat or mail." className="sm:col-span-2">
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
                <F label="Workflow" hint="The path its values take each period, as for the original." className="sm:col-span-2">
                  <label className="flex items-center gap-2 text-sm max-sm:min-h-11">
                    <Checkbox name="workflow_id" value={String(copy.workflow.id)} defaultChecked />
                    {copy.workflow.name}
                  </label>
                </F>
              )}
            </div>
          </Section>

          <Section title="Target">
            <div className="grid gap-4 sm:grid-cols-3">
              <F label="Which way is good">
                <NativeSelect name="polarity" defaultValue={d.polarity} className="w-full">
                  {(Object.keys(POLARITY_LABEL) as Polarity[]).map((p) => <option key={p} value={p}>{POLARITY_LABEL[p]}</option>)}
                </NativeSelect>
              </F>
              <F label="Target from"><Input name="target_min" type="number" step="any" defaultValue={d.target_min ?? ""} /></F>
              <F label="Target to"><Input name="target_max" type="number" step="any" defaultValue={d.target_max ?? ""} /></F>
            </div>
          </Section>

          <MoreOptions
            initial={{ unit: d.unit, unit_position: d.unit_position, decimals: d.decimals, submission_rule: d.submission_rule, aggregation: d.aggregation, sources: d.sources as string[], attainment_method: d.attainment_method ?? "", ask_note: d.ask_note ?? ASK_NOTE_DEFAULT }}
            sourceLabels={Object.fromEntries(SOURCES.filter((s) => s.id !== "teams" || teamsPreview()).map((s) => [s.id, s.label]))}
            attainmentLabels={ATTAINMENT_METHOD_LABEL}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <UnitSide />
              <UnitDecimals />
              <F label="A second value for the same period" hint="What happens when one arrives.">
                <NativeSelect name="submission_rule" defaultValue={d.submission_rule} className="w-full">
                  {(Object.keys(RULE_LABEL) as SubmissionRule[]).map((r) => <option key={r} value={r}>{RULE_LABEL[r]}: {RULE_HINT[r]}</option>)}
                </NativeSelect>
              </F>
              <F label="Aggregation" hint="How values combine into a longer period, for QoQ or YoY." className="sm:col-span-2">
                <NativeSelect name="aggregation" defaultValue={d.aggregation} className="w-full">
                  <option value="sum">Sum: counts and amounts, such as revenue or deals</option>
                  <option value="average">Average: levels, such as a score or a delivery time</option>
                  <option value="last">Last value: stocks, such as a balance or headcount</option>
                  <option value="none">Does not combine: rates and ratios</option>
                </NativeSelect>
              </F>
              <F label="Sources" className="sm:col-span-2">
                <div className="flex flex-wrap gap-4">
                  {SOURCES.filter((s) => s.id !== "teams" || teamsPreview()).map((s) => (
                    <label key={s.id} className="flex items-center gap-2 text-sm max-sm:min-h-11">
                      <Checkbox name="sources" value={s.id} defaultChecked={(d.sources as SourceId[]).includes(s.id)} />
                      {s.label} {s.simulated && demo && <span className="text-xs text-muted-foreground">(played in the demo)</span>}
                    </label>
                  ))}
                  {/* While Teams is a preview (spec 0076) it has no box, and a new Metric still takes it. */}
                  {!teamsPreview() && (d.sources as SourceId[]).includes("teams") && <input type="hidden" name="sources" value="teams" />}
                </div>
              </F>
              <AttainmentMethodField id="new-attainment" value={d.attainment_method} workspaceMethod={attainmentMethod} className="sm:col-span-2" />
              <AskNoteField id="new-ask-note" value={d.ask_note} className="sm:col-span-2" />
            </div>
          </MoreOptions>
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
