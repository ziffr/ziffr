"use client";
// Making a Feed in one form with one Save (spec 0130, option C; GLOSSARY: Feed, Feed Key, Feed figure, Automation Template): the name, what
// sends the numbers, the Metrics it may fill with each one's figure, how often it runs (an automation tool only) and a key. After Save the
// key is shown once, with the template downloads for an automation tool. Editing a Feed keeps its small Save buttons (feeds.tsx). Owners
// and Admins only; the core checks everything first and again.
import { joinedWords } from "@ziffr/core/pack-join-words";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { SheetSetUpRows } from "@/components/sheet-set-up-rows";
import { Download } from "lucide-react";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import { SettingsSection } from "@/components/page-templates";
import { CopyButton } from "@/components/copy-button";
import { save } from "@/lib/save-file";
import { createFeedWithSetup } from "@/app/feed-actions";
import { downloadFeedTemplate } from "@/app/feed-template-actions";
import type { FeedSchedule } from "@ziffr/core/feed-schedule-rules";
import type { FeedSetupResult } from "@ziffr/core/feed-setup";
import type { TemplateSteps } from "@ziffr/core/template-steps";
import { TemplateNextSteps, type StepsFor } from "@/components/template-next-steps";
import { matching, TickAll } from "@/components/tick-all";
import { SendValues, type SendSetup } from "./send-values";
import { AutomationHere } from "@/components/fill-from-n8n";
import { TemplateSheetFields, SheetStillOpen, NO_SHEET } from "@/components/template-sheet-fields";

/** What sends the numbers: an automation tool has a schedule and files to download; a program of one's own or another Feed kit has neither. */
export type FeedKind = "tool" | "program";

/** The most Metrics a Feed takes at once: FEED_SETUP_METRICS_MAX in the core, which a browser file cannot import (a template download takes as many). */
const MOST = 200;

const DAYS = [["Sun", 0], ["Mon", 1], ["Tue", 2], ["Wed", 3], ["Thu", 4], ["Fri", 5], ["Sat", 6]] as const;
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

/** The time zones grouped by their region (the part before the first slash; those without one under "Other"), so the list is not one flat run of about 600 names. */
export function zoneGroups(zones: string[]): [string, string[]][] {
  const by = new Map<string, string[]>();
  for (const z of zones) {
    const region = z.includes("/") ? z.slice(0, z.indexOf("/")) : "Other";
    by.set(region, [...(by.get(region) ?? []), z]);
  }
  return [...by.entries()].sort(([a], [b]) => (a === "Other" ? -1 : b === "Other" ? 1 : a.localeCompare(b)));
}

/** The schedule's own fields: kind, then only what that kind needs, and the time zone. */
function ScheduleFields({ zoneDefault, value, onChange }: { zoneDefault: string; value: { kind: FeedSchedule["kind"]; time: string; every: number; days: number[]; zone: string }; onChange: (v: { kind: FeedSchedule["kind"]; time: string; every: number; days: number[]; zone: string }) => void }) {
  const zones = useMemo(() => {
    const all = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
    return ["UTC", ...all.filter((z) => z !== "UTC")];
  }, []);
  const set = (p: Partial<typeof value>) => onChange({ ...value, ...p });
  return (
    <fieldset className="space-y-3 rounded-[var(--radius-control)] border border-border p-3">
      <legend className="px-1 font-medium">How often it runs</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor="new-feed-sched-kind">Runs</FieldLabel>
          <NativeSelect id="new-feed-sched-kind" className="w-full" value={value.kind} onChange={(e) => set({ kind: e.target.value as FeedSchedule["kind"] })}>
            <option value="hourly">every hour</option>
            <option value="daily">every day</option>
            <option value="days">every few days</option>
            <option value="weekdays">on chosen weekdays</option>
          </NativeSelect>
        </Field>
        {value.kind === "days" && (
          <Field>
            <FieldLabel htmlFor="new-feed-sched-every">Every how many days (1 to 31)</FieldLabel>
            <Input id="new-feed-sched-every" type="number" inputMode="numeric" min={1} max={31} value={value.every} onChange={(e) => set({ every: Number(e.target.value) })} />
          </Field>
        )}
        {value.kind !== "hourly" && (
          <Field>
            <FieldLabel htmlFor="new-feed-sched-time">At</FieldLabel>
            <Input id="new-feed-sched-time" type="time" value={value.time} onChange={(e) => set({ time: e.target.value })} />
          </Field>
        )}
        <Field className={value.kind === "hourly" ? "" : "sm:col-span-2"}>
          <FieldLabel htmlFor="new-feed-sched-zone">Time zone</FieldLabel>
          <NativeSelect id="new-feed-sched-zone" className="w-full" value={value.zone} onChange={(e) => set({ zone: e.target.value })}>
            {zoneGroups(zones.includes(value.zone) ? zones : [value.zone, ...zones]).map(([region, list]) => (
              <optgroup key={region} label={region}>{list.map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}</option>)}</optgroup>
            ))}
          </NativeSelect>
        </Field>
      </div>
      {value.kind === "weekdays" && (
        <div role="group" aria-label="Weekdays" className="flex flex-wrap gap-x-4 gap-y-1">
          {DAYS.map(([label, n]) => (
            <label key={n} className="flex min-h-11 items-center gap-2" htmlFor={`new-feed-day-${n}`}>
              <NativeCheckbox id={`new-feed-day-${n}`} className="size-5" checked={value.days.includes(n)} onChange={(e) => set({ days: e.target.checked ? [...value.days, n].sort() : value.days.filter((d) => d !== n) })} />
              {label}
            </label>
          ))}
        </div>
      )}
      <p className="text-muted-foreground">The schedule is written into the file you download. Its default time zone is the Workspace’s ({zoneDefault.replace(/_/g, " ")}).</p>
    </fieldset>
  );
}

/** The schedule as the core wants it, or null while the fields are not complete. */
export function scheduleOf(v: { kind: FeedSchedule["kind"]; time: string; every: number; days: number[] }): FeedSchedule | null {
  if (v.kind === "hourly") return { kind: "hourly" };
  if (!/^\d\d:\d\d$/.test(v.time)) return null;
  const [hour, minute] = v.time.split(":").map(Number);
  if (v.kind === "daily") return { kind: "daily", hour, minute };
  if (v.kind === "days") return Number.isInteger(v.every) && v.every >= 1 && v.every <= 31 ? { kind: "days", every: v.every, hour, minute } : null;
  return v.days.length ? { kind: "weekdays", days: v.days, hour, minute } : null;
}

/** The one form that makes a Feed. `onMade` says whether the Feed just made has a key; `onClose` is called when the person is done with the result (or cancels). */
export function NewFeedForm({ metrics, workspaceZone, send, feeds, onMade, onClose, canCancel, initial }: { metrics: { id: number; name: string }[]; workspaceZone: string; send: SendSetup; feeds: { id: string; name: string; metricCount?: number; hasKey?: boolean }[]; onMade: (key: boolean) => void; onClose: () => void; canCancel: boolean; /** Where one Metric is being connected: it starts ticked, and only its template is listed first. */ initial?: { name: string; metricId: number; template?: string } }) {
  const { templates, makeTemplates } = send;
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [pending, start] = useTransition();
  const [name, setName] = useState(initial?.name ?? "");
  const [kind, setKind] = useState<FeedKind>("tool");
  const [ticked, setTicked] = useState<Record<number, string>>(initial ? { [initial.metricId]: "" } : {});
  const [find, setFind] = useState("");
  // A program of one’s own names its numbers itself, so its figures sit behind "Advanced".
  const [advanced, setAdvanced] = useState(false);
  const showFigures = kind === "tool" || advanced;
  const [sched, setSched] = useState({ kind: "daily" as FeedSchedule["kind"], time: "06:00", every: 2, days: [1] as number[], zone: workspaceZone });
  const [makeKey, setMakeKey] = useState(true);
  const [keyName, setKeyName] = useState("Main key");
  const [expires, setExpires] = useState(inDays(90));
  const [result, setResult] = useState<{ made: FeedSetupResult; kind: FeedKind } | null>(null);
  const [downloaded, setDownloaded] = useState<string | null>(null);
  // The sheet template whose fields are open, what was typed, and what the file downloaded last still asks for.
  const [asking, setAsking] = useState<string | null>(null);
  const [sheet, setSheet] = useState(NO_SHEET);
  const [missing, setMissing] = useState<string[]>([]);
  // What to do next with the file just downloaded, and what the "Email me these steps" button needs; they hold no key.
  const [steps, setSteps] = useState<{ automationUrl?: string | null; changeAddress?: string | null; next: TemplateSteps; mail: StepsFor } | null>(null);
  const ids = Object.keys(ticked).map(Number);
  const schedule = scheduleOf(sched);
  const blocker = ids.length > MOST ? `A Feed takes ${MOST} Metrics at once: untick ${ids.length - MOST}.` : !name.trim() ? "Name the Feed." : kind === "tool" && !schedule ? "Finish how often it runs." : makeKey && !keyName.trim() ? "Name the key." : null;
  const submit = () => start(async () => {
    try {
      const made = unwrap(await createFeedWithSetup({
        name,
        metrics: ids.map((metricId) => ({ metricId, figure: (showFigures && ticked[metricId]) || null })),
        schedule: kind === "tool" && schedule ? { schedule, timeZone: sched.zone } : null,
        key: makeKey ? { name: keyName, expiresOn: expires } : null,
      })) as FeedSetupResult;
      setResult({ made, kind });
      onMade(Boolean(made.secret));
      // No toast: the page changes to "Feed is ready", and a toast sat on top of the Download buttons.
      window.scrollTo?.({ top: 0 });
    } catch (err) {
      // The core's words say exactly what was saved and what was not.
      toast.error("Not done", { description: shown(err), duration: 15000 });
    }
  });
  const download = (template: string, tool: "n8n" | "make") => start(async () => {
    if (!result) return;
    try {
      const r = unwrap(await downloadFeedTemplate({ template, tool, metrics: result.made.metricIds, feedId: result.made.feedId, newFeedName: "", makeKey: false, ...(tool === "n8n" && asking === template ? { sheet } : {}) })) as { fileName: string; workflow: string; next: TemplateSteps; automationUrl?: string | null; changeAddress?: string | null; whereMissing?: string[] };
      save(r.fileName, r.workflow, "application/json");
      setDownloaded(r.fileName);
      setMissing(r.whereMissing ?? []);
      setSteps({ automationUrl: r.automationUrl, changeAddress: r.changeAddress, next: r.next, mail: { tool, template, metrics: result.made.metricIds, feedId: result.made.feedId } });
    } catch (err) { toast.error("Nothing was made", { description: shown(err) }); }
  });

  if (result) {
    const { made } = result;
    const list = [...templates.map((t) => ({ ...t, tool: "n8n" as const, group: "n8n" })), ...makeTemplates.map((t) => ({ ...t, tool: "make" as const, group: "Make" }))].sort((a, b) => Number(b.id === initial?.template) - Number(a.id === initial?.template));
    return (
      <SettingsSection title={`Feed “${made.name}” is ready`} footer={<Button type="button" onClick={onClose}>Done</Button>}>
        {made.secret ? (
          <div className="space-y-2 rounded-[var(--radius-control)] bg-muted p-3 text-sm">
            <Field>
              <FieldLabel htmlFor="new-feed-secret">Your Feed Key. It is shown only once: copy it now and keep it secret.</FieldLabel>
              <div className="flex flex-wrap items-center gap-2">
                <Input id="new-feed-secret" readOnly value={made.secret} onFocus={(e) => e.target.select()} aria-label="New Feed Key" className="min-w-0 flex-1 font-mono" />
                <CopyButton text={made.secret} what="the Feed Key" className="max-md:h-11" />
              </div>
            </Field>
            <p className="text-xs text-muted-foreground">Where the Feed runs, set it as <code className="font-mono">ZIFFR_FEED_KEY</code>; in an automation tool, paste it as Bearer, a space and the key.</p>
          </div>
        ) : <p className="text-sm text-muted-foreground">No key was made. Open the Feed in the list and make one when it should start sending.</p>}
        {made.joined?.length > 0 && <p role="status" className="break-words text-sm">{joinedWords(made.joined)}</p>}
        {made.tooRare?.map((w) => <p key={w} role="status" className="break-words text-sm text-destructive">{w}</p>)}
        {result.kind === "tool" ? (
          <div className="space-y-2 text-sm">
            <p className="font-medium">Download the file for your tool</p>
            <ul className="divide-y divide-border">
              <SheetSetUpRows feedId={made.feedId} />
              {made.metricIds.length > 0 && list.map((t) => {
                  // A template that reads a sheet first asks where it is; its fields open under its row.
                  const asks = t.tool === "n8n" && t.sheet === true;
                  return (
                    <li key={`${t.tool}-${t.id}`} className="py-2">
                      <div className="flex items-center gap-3">
                        <span className="min-w-0 flex-1"><span className="font-medium">{t.label}</span> <span className="text-xs text-muted-foreground">({t.group})</span><span className="block text-xs text-muted-foreground">{t.reads}</span></span>
                        {!(asks && asking === t.id) && <Button size="sm" variant="outline" className="max-md:h-11" disabled={pending} onClick={() => { if (asks) { setAsking(t.id); setSheet(NO_SHEET); } else download(t.id, t.tool); }} aria-label={`Download ${t.label} for ${t.group}`}><Download aria-hidden /> Download</Button>}
                      </div>
                      {asks && asking === t.id && (
                        <div className="mt-2 space-y-2">
                          <TemplateSheetFields templateId={t.id} value={sheet} onChange={setSheet} metrics={metrics.filter((m) => made.metricIds.includes(m.id))} />
                          <Button size="sm" className="w-full max-md:h-11" disabled={pending} onClick={() => download(t.id, t.tool)} aria-label={`Download ${t.label} for ${t.group}`}><Download aria-hidden /> Download</Button>
                        </div>
                      )}
                    </li>
                  );
                })}
            </ul>
            {made.metricIds.length === 0 && <p className="text-muted-foreground">For the other tools, choose a Metric on the Feed first: a file is made for the Metrics a Feed fills.</p>}
            {downloaded && <p role="status" className="text-muted-foreground">Downloaded <code>{downloaded}</code>. Import it in your tool, then follow the steps in its Start here note, or these.</p>}
            <SheetStillOpen missing={missing} />
            {steps && <><AutomationHere url={steps.automationUrl} change={steps.changeAddress} /><TemplateNextSteps next={steps.next} mail={steps.mail} /></>}
            <p className="text-muted-foreground">Zapier takes text to copy instead of a file: choose <strong>Templates</strong> below.</p>
          </div>
        ) : null}
        <div className="min-w-0 space-y-2 border-t border-border pt-3">
          <h3 className="text-sm font-medium">Step 3: send values</h3>
          <SendValues setup={send} feeds={feeds.some((f) => f.id === made.feedId) ? feeds : [...feeds, { id: made.feedId, name: made.name, metricCount: made.metricIds.length, hasKey: true }]} feedId={made.feedId} metricIds={made.metricIds} keyName={made.secret ? keyName : undefined} templatesOpen={templatesOpen} onTemplatesOpenChange={setTemplatesOpen} />
        </div>
      </SettingsSection>
    );
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!blocker) submit(); }}>
      <SettingsSection
        title="New Feed"
        description="Everything on one page: what sends the numbers, which Metrics it may fill and a key. One Save makes it all."
      >
        <Field>
          <FieldLabel htmlFor="new-feed-name">Name</FieldLabel>
          <Input id="new-feed-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. HubSpot" maxLength={80} />
        </Field>
        <div className="space-y-1 text-sm">
          <p className="mb-1 font-medium">What sends the numbers</p>
          <RadioGroup aria-label="What sends the numbers" value={kind} onValueChange={(v) => setKind(v as FeedKind)} className="gap-0">
            {([["tool", "An automation tool (n8n, Make, Zapier)"], ["program", "My own program or another Feed kit (SQL, GitHub, usage)"]] as const).map(([v, label]) => (
              <label key={v} className="flex min-h-11 items-center gap-3"><RadioGroupItem value={v} /> {label}</label>
            ))}
          </RadioGroup>
        </div>
        <fieldset className="min-w-0 space-y-1 text-sm">
          <legend className="mb-1 font-medium">Metrics it may fill (who submits)</legend>
          {metrics.length === 0 ? <p className="text-muted-foreground">You have no Metric to add yet. You can add the Feed to Metrics later under each Metric’s Settings.</p> : (
            <>
            <TickAll items={metrics} ticked={ids} find={find} onFind={setFind} findLabel="Find a Metric" max={MOST} onChange={(next) => setTicked((t) => Object.fromEntries(next.map((id) => [id, t[id] ?? ""])))} />
            {kind === "program" && (
              <Button type="button" variant="ghost" size="sm" className="min-h-11" aria-expanded={advanced} onClick={() => setAdvanced((v) => !v)}>Advanced: figures</Button>
            )}
            {showFigures && <p id="new-feed-figure-help" className="text-muted-foreground">A figure is what the number is called in your other system, such as closed. CRM and similar templates skip a Metric left empty; others need none.</p>}
            {ids.length >= MOST && metrics.length > MOST && <p className="text-muted-foreground">Add the rest afterwards under each Metric’s Settings.</p>}
            <ul className="space-y-1">
              {matching(metrics, find).map((m) => {
                const on = m.id in ticked;
                return (
                  <li key={m.id} className="space-y-1">
                    <label className="flex min-h-11 items-center gap-3" htmlFor={`new-feed-metric-${m.id}`}>
                      <NativeCheckbox id={`new-feed-metric-${m.id}`} className="size-5" checked={on} onChange={(e) => setTicked((t) => { const n = { ...t }; if (e.target.checked) n[m.id] = ""; else delete n[m.id]; return n; })} />
                      <span className="min-w-0 break-words">{m.name}</span>
                    </label>
                    {on && showFigures && (
                      // Padding, not margin: a Field is as wide as its row, so a margin pushes it past the card.
                      <Field className="min-w-0 pl-8">
                        <FieldLabel htmlFor={`new-feed-figure-${m.id}`}>Figure for {m.name} (optional)</FieldLabel>
                        <Input id={`new-feed-figure-${m.id}`} value={ticked[m.id]} onChange={(e) => setTicked((t) => ({ ...t, [m.id]: e.target.value }))} placeholder="e.g. closed or closed:owner=1234567" aria-describedby="new-feed-figure-help" maxLength={80} className="w-full min-w-0" />
                      </Field>
                    )}
                  </li>
                );
              })}
            </ul>
            </>
          )}
        </fieldset>
        {kind === "tool" && <ScheduleFields zoneDefault={workspaceZone} value={sched} onChange={setSched} />}
        <fieldset className="space-y-2 text-sm">
          <legend className="mb-1 font-medium">Key</legend>
          <label className="flex min-h-11 items-center gap-3" htmlFor="new-feed-make-key">
            <NativeCheckbox id="new-feed-make-key" className="size-5" checked={makeKey} onChange={(e) => setMakeKey(e.target.checked)} />
            Create a key now and show it once
          </label>
          {makeKey && (
            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <Field>
                <FieldLabel htmlFor="new-feed-key-name">Key name</FieldLabel>
                <Input id="new-feed-key-name" value={keyName} onChange={(e) => setKeyName(e.target.value)} maxLength={80} />
              </Field>
              <Field>
                <FieldLabel htmlFor="new-feed-key-until">Until</FieldLabel>
                <Input id="new-feed-key-until" type="date" value={expires} min={inDays(1)} max={inDays(365)} onChange={(e) => setExpires(e.target.value)} />
              </Field>
            </div>
          )}
        </fieldset>
      </SettingsSection>
      {/* Outside the card, which clips: the button stays in reach however long the Metric list is (on a phone, above the tab bar). */}
      <div className="sticky bottom-0 z-20 mt-2 flex flex-wrap items-center gap-2 border-t border-border bg-background py-3 max-md:bottom-[calc(3.25rem+1px+env(safe-area-inset-bottom))]">
        <Button type="submit" className="max-md:h-11" disabled={pending || blocker !== null}>{pending ? "Creating…" : "Create Feed"}</Button>
        {canCancel && <Button type="button" variant="ghost" className="max-md:h-11" disabled={pending} onClick={onClose}>Cancel</Button>}
        <span className="text-sm text-muted-foreground" role="status">{ids.length === 1 ? "1 Metric ticked." : `${ids.length} Metrics ticked.`}{blocker ? ` ${blocker}` : ""}</span>
      </div>
    </form>
  );
}
