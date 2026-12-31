"use client";
// Retention (GLOSSARY: Retention, Condensed Value; spec 0033, ticket #381): the setting for one Metric and for the
// Workspace's default, the preview of what it would do in counts, and the confirmation before anything is turned on.
// Nothing here changes a value: a confirmed Retention waits 7 days that can be used to cancel it. The core checks who
// may set it and the counts again on the server.
import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { isActionError, UNEXPECTED, type ActionError } from "@/lib/action-error";
import { applyRetentionToAll, cancelMetricRetention, previewRetention, previewRetentionForAll, setMetricRetention, setWorkspaceRetention } from "@/app/retention-actions";
import { History } from "lucide-react";
import { PageCard, SettingsSection } from "@/components/page-templates";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SlideOverWindow } from "@/components/slide-over-window";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { CANNOT_CONDENSE, MIN_KEEP_MONTHS, RATING_NOT_CONDENSED, canCondense, condensesInto, type CondenseInto, type Retention } from "@ziffr/core/retention-rules";
import { DELETE_WORD, dayWords, needsConfirmation, retentionWords } from "@ziffr/core/retention-words";
import type { RetentionPreview, WorkspaceRetentionPreview } from "@ziffr/core/retention-setting";
import type { Aggregation, Period } from "@ziffr/core/types";

const YEARS = [2, 3, 5, 7, 10];
const ALL_SPANS: CondenseInto[] = ["week", "month", "quarter", "year"];
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What the person picks: how long, and what then. `keep` is "other" or the years; `then` is none, condense or delete. */
export type Draft = { then: "none" | "condense" | "delete"; keep: string; other: string; into: CondenseInto };

export const draftOf = (r: Retention | null, into: CondenseInto): Draft => {
  if (!r) return { then: "none", keep: "36", other: "", into };
  const years = r.keep_months / 12;
  const listed = Number.isInteger(years) && YEARS.includes(years);
  return { then: r.then, keep: listed ? String(r.keep_months) : "other", other: listed ? "" : String(r.keep_months), into: r.then === "condense" ? r.into : into };
};

/** The setting a draft stands for, as it is sent: null for none; months that are not a whole number are sent as typed
 * so the core says why, never guessed. */
export function settingOf(d: Draft): Retention | null {
  if (d.then === "none") return null;
  const keep_months = d.keep === "other" ? Number(d.other) : Number(d.keep);
  return d.then === "delete" ? { keep_months, then: "delete" } : { keep_months, then: "condense", into: d.into };
}

/** The fields, also used while a Metric is made (extra-settings.tsx): keep for how long, then keep as it is, condense or delete. A Metric that cannot be condensed says why. */
export function RetentionFields({ draft, set, spans, condensable, disabled, rating = false }: { draft: Draft; set: (d: Draft) => void; spans: CondenseInto[]; condensable: boolean; disabled: boolean; /** A Rating is never condensed (the core refuses it): the choice is not offered at all. */ rating?: boolean }) {
  const id = useId();
  return (
    <div className="grid items-start gap-3 sm:grid-cols-2">
      <Field>
        <FieldLabel htmlFor={`${id}-keep`}>Keep values for</FieldLabel>
        <NativeSelect id={`${id}-keep`} className="w-full" value={draft.keep} disabled={disabled || draft.then === "none"} onChange={(e) => set({ ...draft, keep: e.target.value })}>
          {YEARS.map((y) => <option key={y} value={y * 12}>{y} years</option>)}
          <option value="other">Other, in months</option>
        </NativeSelect>
        {draft.keep === "other" && <Input type="number" min={MIN_KEEP_MONTHS} step={1} value={draft.other} disabled={disabled} onChange={(e) => set({ ...draft, other: e.target.value })} aria-label="Months to keep values" />}
      </Field>
      <Field>
        <FieldLabel htmlFor={`${id}-then`}>Then</FieldLabel>
        <NativeSelect id={`${id}-then`} className="w-full" value={draft.then} disabled={disabled} onChange={(e) => set({ ...draft, then: e.target.value as Draft["then"] })}>
          <option value="none">Nothing: keep every value</option>
          {!rating && <option value="condense" disabled={!condensable}>Condense into longer periods</option>}
          <option value="delete">Delete</option>
        </NativeSelect>
      </Field>
      {draft.then === "condense" && (
        <Field>
          <FieldLabel htmlFor={`${id}-into`}>Condense into</FieldLabel>
          <NativeSelect id={`${id}-into`} className="w-full" value={draft.into} disabled={disabled} onChange={(e) => set({ ...draft, into: e.target.value as CondenseInto })}>
            {spans.map((s) => <option key={s} value={s}>{s}s</option>)}
          </NativeSelect>
        </Field>
      )}
      <FieldDescription className="text-xs sm:col-span-2">
        {draft.then === "none" && <>Choose what happens after the keep time first; until then every value is kept. </>}
        At least {MIN_KEEP_MONTHS} months, so a comparison with last year always has its whole span.
        {!condensable && <> {rating ? RATING_NOT_CONDENSED : CANNOT_CONDENSE}</>}
      </FieldDescription>
    </div>
  );
}

/** Runs server actions for a form: a refusal or an unexpected failure is toasted with the title, and `done` gets the answer. */
function useRunner() {
  const [busy, start] = useTransition();
  const run = <T,>(call: () => Promise<T | ActionError>, failed: string, done: (r: T) => void) => start(async () => {
    try {
      const r = await call();
      if (isActionError(r)) toast.error(failed, { description: r.error });
      else done(r);
    } catch {
      toast.error(failed, { description: UNEXPECTED });
    }
  });
  return { busy, run };
}

/** One line of the counts, when there is something to say. */
const Line = ({ n, children }: { n: number; children: React.ReactNode }) => (n > 0 ? <li>{children}</li> : null);

/** The preview of one Metric, in words. Counts only: no value is ever shown here. */
export function RetentionCounts({ p }: { p: RetentionPreview }) {
  if (p.problem) return <p role="status" className="text-sm">{p.problem}</p>;
  const condense = p.setting.then === "condense";
  const removesNothing = [p.periods, p.forecasts, p.provisional, p.projections, p.targets, p.breakdownRows, p.supersededValues, p.valueNotes, p.lockedPeriods].every((n) => n === 0);
  return (
    <div role="status" className="space-y-2 text-sm">
      {p.periods === 0 ? (
        !removesNothing ? null : <p>Nothing would change today: no period is older than the keep time.</p>
      ) : (
        <p className="font-medium">
          {condense ? `${plural(p.periods, "period")} (${plural(p.values, "value")}) would be condensed into ${plural(p.condensedValues, "Condensed Value")}` : `${plural(p.periods, "period")} (${plural(p.values, "value")}) would be deleted`},
          from {dayWords(p.firstPeriod!)} to {dayWords(p.lastPeriod!)}.
        </p>
      )}
      <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
        <Line n={p.breakdownRows}>{plural(p.breakdownRows, "Breakdown row")} of those periods go, in both modes.</Line>
        <Line n={p.supersededValues}>{plural(p.supersededValues, "Superseded Value")} (earlier values) go with them.</Line>
        <Line n={p.valueNotes}>{plural(p.valueNotes, "Value Note")} go with their values.</Line>
        <Line n={p.targets}>{plural(p.targets, "Target")} {condense ? "are folded into the Condensed Values, so Attainment stays" : "go with their periods"}.</Line>
        <Line n={p.projections}>{plural(p.projections, "Projection")} of past periods go: they were never values.</Line>
        <Line n={p.forecasts}>{plural(p.forecasts, "forecast")} of past periods go, in both modes.</Line>
        <Line n={p.provisional}>{plural(p.provisional, "Provisional value")} of past periods go, in both modes.</Line>
        <Line n={p.lockedPeriods}>{plural(p.lockedPeriods, "locked period")} {condense ? "are condensed, and the Condensed Value stays locked" : "would be deleted, although they are locked"}.</Line>
        <Line n={p.heldBack}>{plural(p.heldBack, "older period")} stay: open questions, tasks, corrections or approvals still hold them.</Line>
        <Line n={p.uneven}>{plural(p.uneven, "older period")} stay as they are: a longer period would show them differently if condensed.</Line>
        <Line n={p.derivedReaders}>{plural(p.derivedReaders, "Derived Metric")} read this Metric.</Line>
        <Line n={p.snapshots + p.viewLinks}>
          {[p.snapshots ? plural(p.snapshots, "Snapshot") : "", p.viewLinks ? plural(p.viewLinks, "frozen View Link") : ""].filter(Boolean).join(" and ")} already show these periods and keep them
          {p.snapshotNames.length > 0 && <>: {p.snapshotNames.join("; ")}</>}.
        </Line>
      </ul>
      {!condense && p.periods > 0 && <p>Snapshots and decks that already show these values keep them. Delete those first if they must go too.</p>}
    </div>
  );
}

/** The workspace preview: totals, and one line per Metric. */
function AllCounts({ p }: { p: WorkspaceRetentionPreview }) {
  const condense = p.setting.then === "condense";
  return (
    <div role="status" className="space-y-2 text-sm">
      <p className="font-medium">
        {plural(p.applies, "Metric")} would get this Retention{p.totals.periods > 0
          ? `; ${plural(p.totals.periods, "period")} (${plural(p.totals.values, "value")}) would be ${condense ? `condensed into ${plural(p.totals.condensedValues, "Condensed Value")}` : "deleted"}`
          : p.totals.forecasts + p.totals.provisional > 0 ? "" : ", and nothing would change today"}.
      </p>
      {p.skipped.count > 0 && <p className="text-muted-foreground">{plural(p.skipped.count, "Metric")} are left out. {p.skipped.reasons.join(" ")}</p>}
      <ul className="max-h-48 list-disc space-y-1 overflow-auto pl-5 text-muted-foreground">
        {p.metrics.filter((m) => m.periods > 0).map((m) => <li key={m.metricId}>{m.name}: {plural(m.periods, "period")} from {dayWords(m.firstPeriod!)} to {dayWords(m.lastPeriod!)}.</li>)}
      </ul>
      {p.totals.forecasts > 0 && <p>{plural(p.totals.forecasts, "forecast")} of past periods would go.</p>}
      {p.totals.provisional > 0 && <p>{plural(p.totals.provisional, "Provisional value")} of past periods would go.</p>}
      {p.totals.lockedPeriods > 0 && !condense && <p>{plural(p.totals.lockedPeriods, "locked period")} would be deleted.</p>}
      {!condense && p.totals.periods > 0 && <p>Snapshots and decks that already show these values keep them. Delete those first if they must go too.</p>}
    </div>
  );
}

const savedToast = (startsOn: string | null | undefined) =>
  toast.success(startsOn ? `It starts on ${dayWords(startsOn)}` : "Saved", { description: startsOn ? "Until then you can cancel it here. Nothing is changed before." : undefined });

// The panel's content for turning a Metric's Retention on: the counts it was opened with, and the typed name before anything is deleted.
function ConfirmMetricRetention({ metricId, name, setting, counts, runner, onDone }: { runner: ReturnType<typeof useRunner>; metricId: number; name: string; setting: Retention; counts: RetentionPreview; onDone: () => void }) {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const typedId = useId();
  const { busy, run } = runner;
  const needsName = setting.then === "delete";
  const save = () => run(() => setMetricRetention(metricId, setting, counts.fingerprint, typed), "Not saved", (r) => {
    onDone();
    savedToast(r.starts_on);
    router.refresh();
  });
  return (
    <div className="phone-fields space-y-4 pt-1">
      <RetentionCounts p={counts} />
      {needsName && (
        <p className="text-sm"><a className="underline" href={`/retention-values?metric=${metricId}&keep=${encodeURIComponent(String(setting.keep_months))}&then=delete`} download>Download these values</a> as a CSV before you confirm: what it would delete, with earlier values, Breakdown rows and Targets. Ziffr writes the download in the Audit Log.</p>
      )}
      <p className="text-sm text-muted-foreground">It starts on the 8th day. Until then you, the Metric&rsquo;s owner and anyone who may set it can cancel it, and nothing is changed. The owner and you get a message now and one the day before.</p>
      {needsName && (
        <Field>
          <FieldLabel htmlFor={typedId}>Type the Metric&rsquo;s name to confirm</FieldLabel>
          <Input id={typedId} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </Field>
      )}
      <Button className="w-full max-sm:min-h-11" disabled={busy || (needsName && typed.trim() !== name)} onClick={save}>{busy ? "Saving…" : "Confirm"}</Button>
    </div>
  );
}

// The same for Apply to existing Metrics.
function ConfirmApplyRetention({ setting, counts, runner, onDone }: { runner: ReturnType<typeof useRunner>; setting: Retention | null; counts: WorkspaceRetentionPreview; onDone: () => void }) {
  const router = useRouter();
  const [typed, setTyped] = useState("");
  const typedId = useId();
  const { busy, run } = runner;
  const deleting = setting?.then === "delete";
  const apply = () => run(() => applyRetentionToAll(setting, counts.fingerprint, typed), "Not applied", (r) => {
    onDone();
    toast.success(`${plural(r.applied, "Metric")} now wait 7 days`, { description: `${r.changed ? `${plural(r.changed, "Metric")} changed meanwhile and were left out. ` : ""}Each can be cancelled on its own page. Nothing is changed before.` });
    router.refresh();
  });
  return (
    <div className="phone-fields space-y-4 pt-1">
      <AllCounts p={counts} />
      <p className="text-sm text-muted-foreground">Each Metric starts on the 8th day. Until then it can be cancelled on its own page, and nothing is changed. The owner of each Metric gets a message now and one the day before.</p>
      {deleting && (
        <Field>
          <FieldLabel htmlFor={typedId}>Type &ldquo;{DELETE_WORD}&rdquo; to confirm</FieldLabel>
          <Input id={typedId} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </Field>
      )}
      <Button className="w-full max-sm:min-h-11" disabled={busy || (deleting && typed.trim() !== DELETE_WORD)} onClick={apply}>{busy ? "Applying…" : "Confirm"}</Button>
    </div>
  );
}

/** The Retention on a Metric's page: what is in force, what waits for its first day, and, for those who may set it, the form. */
export function MetricRetention({ metricId, name, period, aggregation, kind, retention, pending, canSet, status, suggested = null }: {
  metricId: number; name: string; period: Period; aggregation: Aggregation; /** "rating" takes no condensing. */ kind?: string | null; retention: Retention | null;
  pending: { retention: Retention; starts_on: string; note: string; cancellable: boolean } | null; canSet: boolean;
  /** What the daily job last had to say, for those who may set the Retention. */
  status?: { note: string; stopped: boolean; lastRunOn: string | null } | null;
  /** A setting the Usage page suggested: it starts in the form with its counts shown, and nothing is set by it. */
  suggested?: Retention | null;
}) {
  const router = useRouter();
  const spans = useMemo(() => condensesInto(period), [period]);
  const condensable = canCondense({ aggregation, formula: null, kind });
  const [draft, setDraft] = useState<Draft>(() => draftOf(pending?.retention ?? retention ?? suggested, spans[Math.min(1, spans.length - 1)] ?? "month"));
  const [preview, setPreview] = useState<{ for: string; counts: RetentionPreview } | null>(null);
  const [open, setOpen] = useState(false);
  const { busy, run } = useRunner();
  // Kept here, not in the panel: closing and reopening it must not send a second confirmation while one is on its way.
  const confirming = useRunner();
  const setting = settingOf(draft);
  const key = JSON.stringify(setting);
  const shown = preview && preview.for === key ? preview.counts : null;
  const unchanged = key === JSON.stringify(pending?.retention ?? retention);
  // A Retention the job holds back or stopped is confirmed anew with the same setting, after looking at the counts again.
  const again = setting !== null && Boolean(retention) && !pending && unchanged && Boolean(status?.note || status?.stopped);
  const needs = setting !== null && (needsConfirmation(retention, setting) || again);

  const show = () => run(() => previewRetention(metricId, setting), "Not shown", (counts) => setPreview({ for: key, counts }));
  const save = () => run(() => setMetricRetention(metricId, setting), "Not saved", (r) => {
    setPreview(null);
    savedToast(r.starts_on);
    router.refresh();
  });
  const cancel = () => run(() => cancelMetricRetention(metricId), "Not cancelled", () => {
    toast.success("Cancelled. Nothing was changed.");
    router.refresh();
  });

  // A suggestion from Usage opens with its counts already shown (a read; the person still turns it on, or not).
  useEffect(() => {
    if (suggested && canSet) run(() => previewRetention(metricId, suggested), "Not shown", (counts) => setPreview({ for: key, counts }));
    // Once, for the suggestion the page was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <PageCard id="retention" title={<span className="flex items-center gap-2"><History aria-hidden className="size-4" /> Retention</span>} className="text-sm">
      <p className="mb-3 text-xs text-muted-foreground">How long values are kept, and what then happens to older ones. Nothing is condensed or deleted unless someone turns it on here, after seeing what it would do.</p>
      <p>Now: {retentionWords(retention)}.</p>
      {retention && <p className="text-xs text-muted-foreground">A daily job does it, in small steps, so a first run over many years of values takes several days.{status?.lastRunOn && <> It last looked on {dayWords(status.lastRunOn)}.</>}</p>}
      {status?.note && (
        <Alert role="status" className="mt-2"><p>{status.stopped ? <strong>Stopped. </strong> : null}{status.note}</p></Alert>
      )}
      {pending && (
        <Alert role="status" className="mt-2">
          <p className="font-medium">{retentionWords(pending.retention)}</p>
          <p>{pending.note}</p>
          {canSet && pending.cancellable && <Button size="sm" variant="outline" className="mt-2 justify-self-start" disabled={busy} onClick={cancel}>Cancel</Button>}
        </Alert>
      )}
      {canSet ? (
        <div className="mt-4 space-y-3">
          <RetentionFields draft={draft} set={setDraft} spans={spans} condensable={condensable} disabled={busy} rating={kind === "rating"} />
          {shown && <RetentionCounts p={shown} />}
          <div className="flex flex-wrap gap-2">
            {setting && <Button size="sm" variant="outline" disabled={busy} onClick={show}>Show what it would do</Button>}
            {needs ? (
              <Button size="sm" disabled={busy || confirming.busy || !shown || Boolean(shown.problem)} onClick={() => setOpen(true)}>{again ? "Confirm again…" : "Turn on…"}</Button>
            ) : (
              <Button size="sm" disabled={busy || unchanged} onClick={save}>Save</Button>
            )}
          </div>
          {needs && !shown && <p className="text-xs text-muted-foreground">Show what it would do first: turning it on needs the numbers in front of you.</p>}
        </div>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">Only Owners, Admins and the Metric&rsquo;s owner set it.</p>
      )}
      {open && shown && setting && (
        <SlideOverWindow title={`${setting.then === "delete" ? "Delete old values" : "Condense old values"} of ${name}?`} onClose={() => setOpen(false)}>
          <ConfirmMetricRetention runner={confirming} metricId={metricId} name={name} setting={setting} counts={shown} onDone={() => { setOpen(false); setPreview(null); }} />
        </SlideOverWindow>
      )}
    </PageCard>
  );
}

/** The Workspace's default Retention, copied into every new Metric, and Apply to existing Metrics. Owners set it;
 * Admins read it. */
export function WorkspaceRetention({ retention, canSet }: { retention: Retention | null; canSet: boolean }) {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft>(() => draftOf(retention, "month"));
  const [preview, setPreview] = useState<{ for: string; counts: WorkspaceRetentionPreview } | null>(null);
  const [open, setOpen] = useState(false);
  const { busy, run } = useRunner();
  // Kept here, not in the panel: closing and reopening it must not send a second confirmation while one is on its way.
  const confirming = useRunner();
  const setting = settingOf(draft);
  const key = JSON.stringify(setting);
  const shown = preview && preview.for === key ? preview.counts : null;
  const save = () => run(() => setWorkspaceRetention(setting), "Not saved", () => {
    toast.success("Saved", { description: "It changes no Metric that exists." });
    router.refresh();
  });
  const show = () => run(() => previewRetentionForAll(setting), "Not shown", (counts) => setPreview({ for: key, counts }));
  return (
    <SettingsSection
      id="retention" title="Retention"
      description="How long Metrics keep their values, and what then happens to older ones. The default is copied into each new Metric when it is made, and then waits 7 days like any Retention; it changes no Metric that exists. Without one, every value is kept."
      footer={canSet ? (
        <>
          <Button disabled={busy || key === JSON.stringify(retention)} onClick={save}>Save as the default</Button>
          {setting && <Button variant="outline" disabled={busy} onClick={show}>Apply to existing Metrics…</Button>}
        </>
      ) : undefined}
    >
      <p className="text-sm">Default for new Metrics: {retentionWords(retention)}.</p>
      {canSet ? (
        <>
          <RetentionFields draft={draft} set={setDraft} spans={ALL_SPANS} condensable disabled={busy} />
          <p className="text-xs text-muted-foreground">A Metric that cannot be condensed, or whose period does not fit, gets no default.</p>
          {shown && (
            <div className="space-y-3 rounded-[var(--radius-control)] border border-[var(--border)] p-3">
              <AllCounts p={shown} />
              <Button disabled={busy || confirming.busy || shown.applies === 0} onClick={() => setOpen(true)}>Turn on for {plural(shown.applies, "Metric")}…</Button>
            </div>
          )}
        </>
      ) : (
        <p className="text-xs text-muted-foreground">Only Owners set it.</p>
      )}
      {open && shown && (
        <SlideOverWindow title={`Apply to ${plural(shown.applies, "Metric")}?`} onClose={() => setOpen(false)}>
          <ConfirmApplyRetention runner={confirming} setting={setting} counts={shown} onDone={() => { setOpen(false); setPreview(null); }} />
        </SlideOverWindow>
      )}
    </SettingsSection>
  );
}
