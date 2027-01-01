"use client";
// Filling a template's Slots (GLOSSARY: Slot, Dashboard Template, Deck Template): a Metric for each, or one or more for
// a Slot of several. Only offers the Metrics the page sent, which the core decided this person sees; the core checks
// every one again when the template is used.
import { Checkbox } from "@/components/ui/checkbox";
import { FieldLegend, FieldSet } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import { useRef } from "react";
import type { Slot } from "@ziffr/core/types";
import type { OfferedPick } from "@ziffr/core/offered-picker";
import { NewMetricHere, type NewMetricOffer } from "./new-metric-here";
import { OfferedBadge, viewRefusal, whyNotOffered } from "./offered-pick";

/** One field per Slot: a list to pick one Metric from, or boxes to tick for a Slot of several. */
export function SlotFills({ slots, metrics, fills, onChange, original, tags = [], tagFillable = [], tagFills = [], onTagFills, offered, newMetric }: {
  /** `note` stands for ", one or more" after the label of a Slot of several. */
  slots: (Pick<Slot, "label" | "multiple"> & { note?: string })[]; metrics: { id: number; name: string; unit?: string; period?: string }[]; fills: number[][]; onChange: (fills: number[][]) => void;
  /** The names of the Metrics a Slot was made with, as far as the person sees them: shown as "In the original: …". */
  original?: (slot: number) => string;
  /** The Tags this person sees, and which Slots one may fill ("All Metrics tagged…", GLOSSARY: Tag); the choice per Slot. */
  /** The Offered Metrics this person may place (from the core, never a browser query) and the View the Slots are for: a group "From <source>" per
   * source Workspace, each with an "Offered" label; a View that takes none says why instead (spec 0100 decision 4). Omitted: nothing offered. */
  offered?: { pick: OfferedPick; view: string | null; full?: string; refusals?: (string | null)[] };
  /** "New Metric" under each Slot, for who may create one; the Metric made is chosen in that Slot. */
  newMetric?: NewMetricOffer;
  tags?: { id: string; name: string }[]; tagFillable?: boolean[]; tagFills?: (string | null)[]; onTagFills?: (tags: (string | null)[]) => void;
}) {
  const setFills = onChange;
  // A Metric is made while the person may go on choosing: it is added to what is chosen when it arrives, not when asked.
  const latest = useRef(fills);
  latest.current = fills;
  const take = (i: number, made: { id: number; name: string }) => {
    if (newMetric!.onCreated(made)) return;
    const next = slots.map((_, j) => latest.current[j] ?? []);
    next[i] = slots[i].multiple ? [...next[i], made.id] : [made.id];
    onChange(next);
  };
  const refusal = offered ? viewRefusal(offered.view) : null;
  const choices = offered && !refusal ? offered.pick.groups.flatMap((g) => g.metrics) : [];
  // A Deck Template says per Slot whether its slides can draw an Offered Metric (spec 0100 decision 4): a Slot that cannot lists none.
  const slotChoices = (i: number) => (offered?.refusals?.[i] ? [] : choices);
  const isOffered = (id: number) => choices.some((c) => c.id === id);
  const taken = fills.flat().filter(isOffered).length;
  // Why one Offered Metric cannot be ticked in Slot `i`, with what the Slot holds already (own and offered Metrics alike set the scale).
  const whyNot = (i: number, c: (typeof choices)[number]) => offered && whyNotOffered({
    pick: offered.pick, view: offered.view, taken, already: fills[i]?.includes(c.id) ?? false, candidate: c, full: offered.full,
    chosen: (fills[i] ?? []).flatMap((id) => { const x = [...metrics, ...choices].find((m) => m.id === id); return x && x.unit !== undefined && x.period ? [{ id: x.id, name: x.name, unit: x.unit, period: x.period as never }] : []; }),
  });
  return (
    // One grid for all Slots: two columns from 640 px, one on a phone, so the labels and lists line up.
    <div className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
    {slots.map((slot, i) => (
      <FieldSet key={i} className="min-w-0 content-start gap-1.5 max-md:[&_select]:h-11">
        <FieldLegend variant="label" className="mb-1">{slot.label}{slot.multiple && <span className="font-normal text-muted-foreground">, {slot.note ?? "one or more"}</span>}</FieldLegend>
        {original?.(i) && <p className="text-xs text-muted-foreground">In the original: {original(i)}</p>}
        {slot.multiple && onTagFills && tagFillable[i] && tags.length > 0 && (
          <NativeSelect
            className="w-full"
            aria-label={`${slot.label}: which Metrics`}
            value={tagFills[i] ?? ""}
            onChange={(e) => onTagFills(slots.map((_, j) => (j === i ? e.target.value || null : tagFills[j] ?? null)))}
          >
            <option value="">Pick Metrics by hand</option>
            {tags.map((t) => <option key={t.id} value={t.id}>All Metrics tagged {t.name}</option>)}
          </NativeSelect>
        )}
        {tagFills[i] ? (
          <p className="text-sm text-muted-foreground">Shows every Metric with this Tag that the person looking may see. A Metric tagged later appears by itself.</p>
        ) : newMetric && !metrics.length && !slotChoices(i).length ? null : slot.multiple ? (
          <ul className="max-h-40 max-md:max-h-44 space-y-0.5 overflow-y-auto rounded-[var(--radius-control)] border border-input p-1.5">
            {metrics.map((m) => {
              const on = fills[i]?.includes(m.id) ?? false;
              return (
                <li key={m.id}>
                  <label className="flex min-h-8 items-center gap-2 rounded-[var(--radius-control)] px-1.5 text-sm hover:bg-muted max-md:min-h-11">
                    <Checkbox checked={on} onCheckedChange={() => setFills(fills.map((f, j) => (j === i ? (on ? f.filter((x) => x !== m.id) : [...f, m.id]) : f)))} />
                    {m.name}
                  </label>
                </li>
              );
            })}
            {slotChoices(i).length > 0 && offered!.pick.groups.map((g) => (
              <li key={g.source} className="pt-1">
                <p className="px-1.5 py-1 text-xs font-medium text-muted-foreground">From {g.source}</p>
                <ul className="space-y-0.5">
                  {g.metrics.map((m) => {
                    const on = fills[i]?.includes(m.id) ?? false;
                    const why = whyNot(i, m);
                    return (
                      <li key={m.id}>
                        <label className={cn("flex min-h-8 items-center gap-2 rounded-[var(--radius-control)] px-1.5 text-sm hover:bg-muted max-md:min-h-11", why && "opacity-60")}>
                          <Checkbox checked={on} disabled={!!why} onCheckedChange={() => setFills(fills.map((f, j) => (j === i ? (on ? f.filter((x) => x !== m.id) : [...f, m.id]) : f)))} />
                          <span className="min-w-0 flex-1 break-words">{m.name}</span>
                          <OfferedBadge />
                        </label>
                        {why && <p className="px-1.5 pb-1 text-xs text-muted-foreground">{why}</p>}
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        ) : (
          <NativeSelect
            className="w-full"
            aria-label={slot.label}
            value={fills[i]?.[0] ?? ""}
            onChange={(e) => setFills(fills.map((f, j) => (j === i ? (e.target.value ? [Number(e.target.value)] : []) : f)))}
          >
            <option value="">Choose a metric</option>
            {metrics.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            {slotChoices(i).length > 0 && offered!.pick.groups.map((g) => (
              <optgroup key={g.source} label={`From ${g.source}`}>
                {g.metrics.map((m) => <option key={m.id} value={m.id} disabled={!!whyNot(i, m)}>{m.name} (Offered)</option>)}
              </optgroup>
            ))}
          </NativeSelect>
        )}
        {newMetric && !tagFills[i] && <NewMetricHere offer={newMetric} slot={slot.label} prominent={!metrics.length && !slotChoices(i).length} onCreated={(m) => take(i, m)} />}
        {refusal && i === 0 && <p role="status" className="text-xs text-muted-foreground">{refusal}</p>}
        {offered?.refusals?.[i] && <p role="status" className="text-xs text-muted-foreground">{offered.refusals[i]}</p>}
        {slotChoices(i).length > 0 && !slot.multiple && (() => { const why = slotChoices(i).map((c) => whyNot(i, c)).find(Boolean); return why ? <p role="status" className="text-xs text-muted-foreground">{why}</p> : null; })()}
      </FieldSet>
    ))}
    </div>
  );
}
