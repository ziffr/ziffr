"use client";
// What a Webhook gets (GLOSSARY: Webhook, Personal Webhook; specs 0034, 0037, 0148): the events, folded by subject in two
// columns, the Workflow and Metric filter of a Workspace Webhook, and the choice of test message. One picker for both
// kinds of Webhook, read from the core's one event list. Names only; the core checks every choice again.
import { useState } from "react";
import { ChevronRightIcon } from "lucide-react";
import { WEBHOOK_EVENT_GROUPS, WEBHOOK_EVENT_LIST, type WebhookEventGroup } from "@ziffr/core/webhook-event-list";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { FieldDescription, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

type EventInfo = (typeof WEBHOOK_EVENT_LIST)[number];

/** A line under an event that says what else it needs, by kind of Webhook. */
const hint = (type: string, personal: boolean): string | null =>
  type.startsWith("export.") ? "Also choose this Webhook on the Scheduled Export."
    : type === "alert.fired" ? (personal ? "Choose this Webhook on the Alert." : "Sent by a Tell step of a Workflow.")
      : null;

const eventsFor = (personal: boolean): readonly EventInfo[] => WEBHOOK_EVENT_LIST.filter((e) => !personal || e.personal);

/** What a Webhook gets, in one line: the events by name while they are few, else how many of each subject. */
export function eventsSummary(events: string[], personal = false): string {
  const all = eventsFor(personal);
  const chosen = all.filter((e) => events.includes(e.type));
  if (chosen.length <= 4) return chosen.map((e) => e.label).join("; ");
  return WEBHOOK_EVENT_GROUPS.flatMap((g) => {
    const n = chosen.filter((e) => e.group === g).length;
    return n ? [`${g} ${n} of ${all.filter((e) => e.group === g).length}`] : [];
  }).join(", ");
}

/** A folding box: its button names the subject and says how much of it is chosen. */
function Fold({ title, count, startOpen, lead, children }: { title: string; count: string; startOpen: boolean; lead?: React.ReactNode; children: React.ReactNode }) {
  // Set once: ticking or clearing never folds a box under the person's hand.
  const [open, setOpen] = useState(startOpen);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="min-w-0 rounded-[var(--radius-control)] border border-border">
      <div className="flex items-center gap-2 px-3">
        {lead}
        <CollapsibleTrigger className="group flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{title}</span>
            <span className="block text-xs text-muted-foreground">{count}</span>
          </span>
          <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground group-data-[panel-open]:rotate-90" />
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent className="border-t border-border px-3 py-1">{children}</CollapsibleContent>
    </Collapsible>
  );
}

/** The events a Webhook takes, as ticks folded by subject. `personal` leaves out what a Personal Webhook cannot choose. */
export function EventPicker({ chosen, onChange, disabled, personal = false }: { chosen: string[]; onChange: (events: string[]) => void; disabled?: boolean; personal?: boolean }) {
  const all = eventsFor(personal);
  const set = (types: string[], on: boolean) => onChange(on ? [...chosen.filter((t) => !types.includes(t)), ...types] : chosen.filter((t) => !types.includes(t)));
  return (
    <FieldSet className="min-w-0 gap-2" disabled={disabled}>
      <FieldLegend variant="label">Events it gets</FieldLegend>
      <div className="grid items-start gap-2 sm:grid-cols-2">
        {WEBHOOK_EVENT_GROUPS.map((g: WebhookEventGroup) => {
          const events = all.filter((e) => e.group === g);
          if (!events.length) return null;
          const n = events.filter((e) => chosen.includes(e.type)).length;
          return (
            <Fold
              key={g}
              title={g}
              count={`${n} of ${events.length} chosen`}
              startOpen={n > 0}
              lead={<Checkbox aria-label={`All of ${g}`} checked={n === events.length} indeterminate={n > 0 && n < events.length} onCheckedChange={() => set(events.map((e) => e.type), n < events.length)} />}
            >
              <div role="group" aria-label={g}>
                {personal && g === "Tasks and Questions" && <p className="py-1 text-xs text-muted-foreground">Those given to you or asked by you.</p>}
                {events.map((e) => (
                  <label key={e.type} className="flex min-h-11 items-start gap-2 py-1.5 text-sm">
                    <Checkbox className="mt-0.5" checked={chosen.includes(e.type)} onCheckedChange={(v) => set([e.type], v === true)} />
                    <span className="min-w-0">
                      <span className="block">{e.label}</span>
                      <span className="block font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">{e.type}</span>
                      {hint(e.type, personal) && <span className="block text-xs text-muted-foreground">{hint(e.type, personal)}</span>}
                    </span>
                  </label>
                ))}
              </div>
            </Fold>
          );
        })}
      </div>
    </FieldSet>
  );
}

/** A Workflow or Metric a Workspace Webhook can be narrowed to. */
export type FilterOption = { id: number; name: string };

/** What a Workspace Webhook is narrowed to; both empty means everything. */
export type FilterChoice = { onlyWorkflowIds: number[]; onlyMetricIds: number[] };

/** One of the two filter boxes. Chosen ids without a name here (a Metric the person cannot see) are counted, never named. */
function OnlyList({ word, title, options, chosen, max, onChange }: { word: "Workflows" | "Metrics"; title: string; options: FilterOption[]; chosen: number[]; max: number; onChange: (ids: number[]) => void }) {
  const [find, setFind] = useState("");
  const unnamed = chosen.filter((id) => !options.some((o) => o.id === id)).length;
  const shown = options.filter((o) => o.name.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <Fold title={title} count={chosen.length ? `${chosen.length} chosen` : `All ${word}`} startOpen={chosen.length > 0}>
      <div role="group" aria-label={title} className="space-y-1 py-1">
        {options.length > 8 && <Input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={`Find in ${word}`} aria-label={`Find in ${word}`} />}
        {!options.length && <p className="text-xs text-muted-foreground">No {word} to choose yet.</p>}
        <div className="max-h-52 overflow-y-auto">
          {shown.map((o) => (
            <label key={o.id} className="flex min-h-11 items-center gap-2 text-sm md:min-h-8">
              <Checkbox checked={chosen.includes(o.id)} disabled={!chosen.includes(o.id) && chosen.length >= max} onCheckedChange={(v) => onChange(v ? [...chosen, o.id] : chosen.filter((x) => x !== o.id))} />
              <span className="min-w-0 [overflow-wrap:anywhere]">{o.name}</span>
            </label>
          ))}
        </div>
        {unnamed > 0 && <p className="text-xs text-muted-foreground">{unnamed} more chosen that you cannot see.</p>}
        {chosen.length > 0 && <Button type="button" variant="link" size="text" className="max-md:h-11" onClick={() => onChange([])}>All {word}</Button>}
      </div>
    </Fold>
  );
}

/** Narrows a Workspace Webhook to chosen Workflows and Metrics. */
export function WebhookFilter({ workflows, metrics, value, max, onChange }: { workflows: FilterOption[]; metrics: FilterOption[]; value: FilterChoice; max: number; onChange: (v: FilterChoice) => void }) {
  return (
    <FieldSet className="min-w-0 gap-2">
      <FieldLegend variant="label">What it is about</FieldLegend>
      <FieldDescription>Nothing chosen means everything. A choice narrows every event that names a Metric or a Workflow.</FieldDescription>
      <div className="grid items-start gap-2 sm:grid-cols-2">
        <OnlyList word="Workflows" title="Only some Workflows" options={workflows} chosen={value.onlyWorkflowIds} max={max} onChange={(onlyWorkflowIds) => onChange({ ...value, onlyWorkflowIds })} />
        <OnlyList word="Metrics" title="Only some Metrics" options={metrics} chosen={value.onlyMetricIds} max={max} onChange={(onlyMetricIds) => onChange({ ...value, onlyMetricIds })} />
      </div>
    </FieldSet>
  );
}

/** "Send test event" with the choice of what to send: a plain ping or a made-up sample of one of the chosen events. */
export function TestEvent({ name, events, disabled, onSend }: { name: string; events: string[]; disabled: boolean; onSend: (event?: string) => void }) {
  const [picked, setPicked] = useState("");
  const offered = WEBHOOK_EVENT_LIST.filter((e) => events.includes(e.type));
  const event = offered.some((e) => e.type === picked) ? picked : "";
  return (
    <div className="flex flex-wrap items-center gap-2">
      {offered.length > 0 && (
        <NativeSelect size="sm" aria-label={`Test message for ${name}`} value={event} onChange={(e) => setPicked(e.target.value)} className="max-md:[&_select]:h-11">
          <NativeSelectOption value="">Plain test (ping)</NativeSelectOption>
          {offered.map((e) => <NativeSelectOption key={e.type} value={e.type}>Sample: {e.label}</NativeSelectOption>)}
        </NativeSelect>
      )}
      <Button size="sm" variant="outline" type="button" className="max-md:h-11" disabled={disabled} onClick={() => onSend(event || undefined)}>Send test event</Button>
    </div>
  );
}
