"use client";
// The form of a Scheduled Export (GLOSSARY: Scheduled Export; spec 0132, ticket #3520): name, Metrics and Tags, schedule, time
// zone, format, the Webhook that is told, and about how large a run will be. The core checks every field and id again.
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { ExportChoices, ExportEstimate } from "@ziffr/core/export-choices";
import type { FeedSchedule } from "@ziffr/core/feed-schedule-rules";
import type { ExportFormat, ScheduledExport } from "@ziffr/core/scheduled-exports";
import { createScheduledExport, estimateScheduledExport, updateScheduledExport } from "@/app/scheduled-export-actions";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { isActionError, shown, unwrap } from "@/lib/action-error";
import { count } from "@/app/connectors/rows";
import { size } from "./words";

const DAYS = [["Sun", 0], ["Mon", 1], ["Tue", 2], ["Wed", 3], ["Thu", 4], ["Fri", 5], ["Sat", 6]] as const;
const pad = (n: number) => String(n).padStart(2, "0");
const toggle = <T,>(list: T[], v: T, on: boolean) => (on ? [...list, v] : list.filter((x) => x !== v));

function Box({ checked, onChange, children }: { checked: boolean; onChange: (on: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex min-h-11 min-w-0 items-center gap-3 text-sm">
      <Checkbox checked={checked} onCheckedChange={(v) => onChange(v === true)} />
      <span className="min-w-0 break-words">{children}</span>
    </label>
  );
}

/** A Workspace Webhook as the form names it: its name and whether it gets export events, never its address. */
export type WebhookChoice = { id: string; name: string; ready: boolean; failed: boolean };

/** A new Scheduled Export, or the saved one being changed. */
export function ExportForm({ choices, webhooks, saved }: { choices: ExportChoices; webhooks: WebhookChoice[]; saved?: ScheduledExport }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const s = saved?.schedule;
  const [name, setName] = useState(saved?.name ?? "");
  const [metricIds, setMetricIds] = useState<number[]>(saved?.metricIds ?? []);
  const [tagIds, setTagIds] = useState<string[]>(saved?.tagIds ?? []);
  const [format, setFormat] = useState<ExportFormat>(saved?.format ?? "csv");
  const [webhookId, setWebhookId] = useState(saved?.webhookId ?? "");
  const [kind, setKind] = useState<FeedSchedule["kind"]>(s?.kind ?? "daily");
  const [time, setTime] = useState(!s || s.kind === "hourly" ? "06:00" : `${pad(s.hour)}:${pad(s.minute)}`);
  const [every, setEvery] = useState(s?.kind === "days" ? s.every : 2);
  const [days, setDays] = useState<number[]>(s?.kind === "weekdays" ? s.days : [1]);
  const [zone, setZone] = useState(saved?.timeZone ?? "UTC");
  const [find, setFind] = useState("");
  const [estimate, setEstimate] = useState<ExportEstimate | null>(null);

  // The zones this browser knows; the server checks the one picked. A new one starts in the browser's own.
  const [zones, setZones] = useState<string[]>(["UTC"]);
  useEffect(() => {
    const all = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
    setZones(["UTC", ...all.filter((z) => z !== "UTC")]);
    if (!saved) setZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  }, [saved]);

  const chosen = metricIds.length + tagIds.length > 0;
  useEffect(() => {
    if (!chosen) { setEstimate(null); return; }
    let live = true;
    const wait = setTimeout(async () => {
      const r = await estimateScheduledExport({ metricIds, tagIds, format }).catch(() => null);
      if (live) setEstimate(r && !isActionError(r) ? r : null);
    }, 400);
    return () => { live = false; clearTimeout(wait); };
  }, [metricIds, tagIds, format, chosen]);

  // Chosen before, but no longer given out: still listed, so it can be taken out.
  const goneMetrics = useMemo(() => (saved?.metricIds ?? []).filter((id) => !choices.metrics.some((m) => m.id === id)), [saved, choices]);
  const goneTags = useMemo(() => (saved?.tagIds ?? []).filter((id) => !choices.tags.some((t) => t.id === id)), [saved, choices]);
  const q = find.trim().toLowerCase();
  const listed = choices.metrics.filter((m) => !q || m.name.toLowerCase().includes(q) || m.from?.toLowerCase().includes(q));

  const [hour, minute] = time.split(":").map(Number);
  const schedule: FeedSchedule =
    kind === "hourly" ? { kind } : kind === "daily" ? { kind, hour, minute } : kind === "days" ? { kind, every, hour, minute } : { kind, days, hour, minute };
  const webhook = webhooks.find((w) => w.id === webhookId);
  const valid = name.trim() !== "" && chosen && /^\d\d:\d\d$/.test(time) && (kind !== "weekdays" || days.length > 0) && (kind !== "days" || (Number.isInteger(every) && every >= 1 && every <= 31));

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const input = { name, metricIds, tagIds, schedule, timeZone: zone, format, webhookId: webhookId || null };
    start(async () => {
      try {
        if (saved) { unwrap(await updateScheduledExport(saved.id, input)); toast.success("Saved"); }
        else { const id = unwrap(await createScheduledExport(input)); toast.success("Scheduled Export created"); router.push(`/connectors/going-out/exports/${id}`); }
      } catch (err) { toast.error("Not saved", { description: shown(err) }); }
    });
  };

  return (
    <form onSubmit={save}>
      <SettingsSection
        title={saved ? "What it writes" : "New Scheduled Export"}
        description="Only Metrics every Member sees can be chosen: share a Metric with Everyone to have it here."
        footer={<Button type="submit" className="min-h-11" disabled={pending || !valid}>{saved ? "Save" : "Create Scheduled Export"}</Button>}
      >
        <Field>
          <FieldLabel htmlFor="export-name">Name</FieldLabel>
          <Input id="export-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="e.g. Warehouse" />
        </Field>
        <FieldSet className="gap-1">
          <FieldLegend variant="label">Metrics</FieldLegend>
          {choices.metrics.length === 0 && <p className="text-sm text-muted-foreground">No Metric is seen by every Member yet.</p>}
          {choices.metrics.length > 8 && <Input aria-label="Search Metrics" placeholder="Search Metrics" value={find} onChange={(e) => setFind(e.target.value)} />}
          <div className="max-h-72 overflow-y-auto">
            {listed.map((m) => <Box key={m.id} checked={metricIds.includes(m.id)} onChange={(on) => setMetricIds((l) => toggle(l, m.id, on))}>{m.name}{m.from && <span className="text-muted-foreground"> from {m.from}</span>}</Box>)}
            {goneMetrics.map((id) => <Box key={id} checked={metricIds.includes(id)} onChange={(on) => setMetricIds((l) => toggle(l, id, on))}>A Metric not every Member sees any more (left out of every run)</Box>)}
          </div>
          {metricIds.length > 0 && <p className="text-sm text-muted-foreground">{metricIds.length} chosen.</p>}
        </FieldSet>
        {(choices.tags.length > 0 || goneTags.length > 0) && (
          <FieldSet className="gap-1">
            <FieldLegend variant="label">Tags</FieldLegend>
            <p className="text-sm text-muted-foreground">Every run takes the Metrics that carry the Tag then.</p>
            <div className="max-h-56 overflow-y-auto">
              {choices.tags.map((t) => <Box key={t.id} checked={tagIds.includes(t.id)} onChange={(on) => setTagIds((l) => toggle(l, t.id, on))}>{t.name}</Box>)}
              {goneTags.map((id) => <Box key={id} checked={tagIds.includes(id)} onChange={(on) => setTagIds((l) => toggle(l, id, on))}>Another Tag</Box>)}
            </div>
          </FieldSet>
        )}
        <div aria-live="polite" className="text-sm">
          {estimate && <p className="text-muted-foreground">About {size(estimate.bytes)} per run: {count(estimate.metrics, "Metric")}, {count(estimate.rows, "row")}{estimate.leftOut ? `, ${estimate.leftOut} left out` : ""}. The most is {estimate.maxMb} MB.</p>}
          {estimate?.tooMuch && <p className="text-destructive">This is more than one run may hold, so runs would fail. Choose fewer Metrics.</p>}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="export-format">Format</FieldLabel>
            <NativeSelect id="export-format" className="w-full" value={format} onChange={(e) => setFormat(e.target.value as ExportFormat)}>
              <option value="csv">CSV</option>
              <option value="json">JSON</option>
            </NativeSelect>
          </Field>
          <Field>
            <FieldLabel htmlFor="export-kind">Runs</FieldLabel>
            <NativeSelect id="export-kind" className="w-full" value={kind} onChange={(e) => setKind(e.target.value as FeedSchedule["kind"])}>
              <option value="hourly">every hour</option>
              <option value="daily">every day</option>
              <option value="days">every few days</option>
              <option value="weekdays">on chosen weekdays</option>
            </NativeSelect>
          </Field>
          {kind === "days" && (
            <Field>
              <FieldLabel htmlFor="export-every">Every how many days (1 to 31)</FieldLabel>
              <Input id="export-every" type="number" inputMode="numeric" min={1} max={31} value={every} onChange={(e) => setEvery(Number(e.target.value))} />
            </Field>
          )}
          {kind !== "hourly" && (
            <Field>
              <FieldLabel htmlFor="export-time">At</FieldLabel>
              <Input id="export-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </Field>
          )}
          <Field>
            <FieldLabel htmlFor="export-zone">Time zone</FieldLabel>
            <NativeSelect id="export-zone" className="w-full" value={zone} onChange={(e) => setZone(e.target.value)}>
              {(zones.includes(zone) ? zones : [zone, ...zones]).map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}
            </NativeSelect>
          </Field>
        </div>
        {kind === "weekdays" && (
          <FieldSet className="gap-0">
            <FieldLegend variant="label">Days</FieldLegend>
            <div className="flex flex-wrap gap-x-5">
              {DAYS.map(([label, d]) => <Box key={d} checked={days.includes(d)} onChange={(on) => setDays((l) => toggle(l, d, on).sort())}>{label}</Box>)}
            </div>
          </FieldSet>
        )}
        <Field>
          <FieldLabel htmlFor="export-webhook">Webhook</FieldLabel>
          <NativeSelect id="export-webhook" className="w-full" value={webhookId} onChange={(e) => setWebhookId(e.target.value)}>
            <option value="">No Webhook</option>
            {webhooks.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </NativeSelect>
          <p className="text-sm text-muted-foreground">It is told when a run is ready or failed: ids, counts, sizes and the address to fetch from, never a value or a name.</p>
          {webhook && !(webhook.ready && webhook.failed) && (
            <p className="text-sm text-destructive">
              This Webhook does not get {webhook.ready ? "“An export failed”" : webhook.failed ? "“An export is ready”" : "export events"} yet.{" "}
              <Link href="/settings/webhooks" className="underline underline-offset-4">Tick them in Webhooks</Link>.
            </p>
          )}
        </Field>
      </SettingsSection>
    </form>
  );
}
