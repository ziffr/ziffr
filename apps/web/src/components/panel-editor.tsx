"use client";
// Edits the panels of a composed Story (GLOSSARY: Panel, Measure, Bridge).
import { Plus, Trash2 } from "lucide-react";
import { isArchived } from "@ziffr/core/metric-row";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { useSeriesReady } from "@/canvas/series-store";
import { MEASURE_LABEL } from "@/views/story-panels";
import type { Anchor, Annotation, CanvasData, MeasureId, Panel, PanelType } from "@ziffr/core/types";
import { periodLabel } from "@ziffr/core/periods";
import { cn } from "@/lib/utils";

const TYPES: { id: PanelType; label: string }[] = [
  { id: "period-bars", label: "Period bars" },
  { id: "bridge", label: "Bridge" },
  { id: "line", label: "Annotated line" },
  { id: "ranked", label: "Ranked bars (breakdown)" },
  { id: "share", label: "Part of the whole (breakdown)" },
  { id: "pictogram", label: "7 in 10 (breakdown)" },
];
/** One tick with its words: a 44 px line on a phone. */
const tick = "flex min-h-8 items-center gap-2 text-sm max-md:min-h-11";

/** The panels of a composed Story, each with what it shows. */
export function PanelEditor({ panels, data, onChange }: { panels: Panel[]; data: CanvasData; onChange: (p: Panel[]) => void }) {
  // A Metric ticked here may not have been sent with the page: its periods and values are fetched (ticket #125).
  useSeriesReady([...new Set(panels.flatMap((p) => p.metricIds))], data);
  const set = (i: number, patch: Partial<Panel>) => onChange(panels.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  return (
    <div className="space-y-3">
      {panels.map((p, i) => {
        const m = data.metrics.find((x) => x.id === p.metricIds[0]);
        const periods = m ? Object.keys(data.breakdowns[m.id] ?? {}).sort().reverse() : [];
        const timeSeries = p.type === "period-bars" || p.type === "line";
        return (
          <fieldset key={i} className="space-y-2 rounded-[var(--radius-control)] border border-border p-2.5">
            <legend className="sr-only">Panel {i + 1}</legend>
            <div className="flex gap-1.5">
              <NativeSelect aria-label="Panel type" value={p.type} onChange={(e) => set(i, { type: e.target.value as PanelType })} className="min-w-0 flex-1">
                {TYPES.map((t) => <NativeSelectOption key={t.id} value={t.id}>{t.label}</NativeSelectOption>)}
              </NativeSelect>
              <Button type="button" variant="ghost" size="icon" aria-label="Remove panel" onClick={() => onChange(panels.filter((_, j) => j !== i))} className="text-muted-foreground"><Trash2 aria-hidden /></Button>
            </div>
            <details className="text-xs" open={p.metricIds.length === 0}>
              <summary className="cursor-pointer text-muted-foreground">
                {p.metricIds.length ? p.metricIds.map((id) => data.metrics.find((x) => x.id === id)?.name).join(", ") : "Choose metrics"}
                {p.metricIds.length > 1 && " (small multiples)"}
              </summary>
              <div className="mt-1.5 grid grid-cols-2 gap-1">
                {/* An Archived Metric is offered only while the panel shows it, so it can be taken out. */}
                {data.metrics.filter((x) => !isArchived(x) || p.metricIds.includes(x.id)).map((x) => (
                  <label key={x.id} className={tick}>
                    <Checkbox checked={p.metricIds.includes(x.id)} onCheckedChange={(on) => set(i, { metricIds: on === true ? [...p.metricIds, x.id] : p.metricIds.filter((id) => id !== x.id) })} />
                    {x.name}
                  </label>
                ))}
              </div>
            </details>
            {timeSeries && (
              <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-1.5">
                <NativeSelect aria-label="Measure" value={p.measure ?? "value"} onChange={(e) => set(i, { measure: e.target.value as MeasureId })} className="w-full">
                  {(Object.keys(MEASURE_LABEL) as MeasureId[]).map((k) => <NativeSelectOption key={k} value={k}>{MEASURE_LABEL[k]}</NativeSelectOption>)}
                </NativeSelect>
                <Input aria-label="Periods" type="number" min={2} max={36} value={p.periods ?? (p.measure && p.measure !== "value" ? 6 : 12)} onChange={(e) => set(i, { periods: Number(e.target.value) })} />
              </div>
            )}
            {p.type === "period-bars" && (
              <div className="grid gap-1.5">
                <NativeSelect aria-label="Highlight" value={p.highlight ?? "last"} onChange={(e) => set(i, { highlight: e.target.value })} className="w-full">
                  <NativeSelectOption value="last">Highlight the last period</NativeSelectOption>
                  <NativeSelectOption value="projection">Highlight projections</NativeSelectOption>
                </NativeSelect>
                <label className={tick}><Checkbox checked={p.projections !== false} onCheckedChange={(on) => set(i, { projections: on === true })} /> Include projections</label>
                {p.metricIds.length > 1 && <label className={tick}><Checkbox checked={!!p.sharedScale} onCheckedChange={(on) => set(i, { sharedScale: on === true })} /> One scale for all metrics</label>}
              </div>
            )}
            {p.type === "bridge" && (
              <div className="grid gap-1.5">
                <NativeSelect aria-label="Bridge" value={p.bridge?.mode ?? "rows"} onChange={(e) => set(i, { bridge: { ...p.bridge, mode: e.target.value as "rows" | "variance" } })} className="w-full">
                  <NativeSelectOption value="rows">Rows of one breakdown</NativeSelectOption>
                  <NativeSelectOption value="variance">Change between two periods</NativeSelectOption>
                </NativeSelect>
                <NativeSelect aria-label="Period" value={p.bridge?.period ?? ""} onChange={(e) => set(i, { bridge: { mode: p.bridge?.mode ?? "rows", ...p.bridge, period: e.target.value || null } })} className="w-full">
                  <NativeSelectOption value="">Latest breakdown</NativeSelectOption>
                  {m && periods.map((x) => <NativeSelectOption key={x} value={x}>{periodLabel(x, m.period, data.yearStart, true)}</NativeSelectOption>)}
                </NativeSelect>
                {p.bridge?.mode === "variance" && (
                  <NativeSelect aria-label="From" value={p.bridge?.from ?? ""} onChange={(e) => set(i, { bridge: { mode: "variance", ...p.bridge, from: e.target.value || null } })} className="w-full">
                    <NativeSelectOption value="">From the breakdown before</NativeSelectOption>
                    {m && periods.map((x) => <NativeSelectOption key={x} value={x}>From {periodLabel(x, m.period, data.yearStart, true)}</NativeSelectOption>)}
                  </NativeSelect>
                )}
              </div>
            )}
            {(["period-bars", "bridge", "ranked", "line"] as PanelType[]).includes(p.type) && m && (
              <Annotations
                value={p.annotations ?? []}
                onChange={(a) => set(i, { annotations: a })}
                periods={(data.series[m.slug] ?? []).slice(-24).map((x) => x.period).reverse()}
                rows={[...new Set(Object.values(data.breakdowns[m.id] ?? {}).flat().map((r) => r.label))]}
                bridge={p.type === "bridge"}
                labelFor={(x) => periodLabel(x, m.period, data.yearStart, true)}
              />
            )}
            {(p.type === "period-bars" || p.type === "bridge") && (
              <div className="grid gap-1.5">
                <NativeSelect aria-label="Reference line" value={p.refLine?.kind ?? ""} onChange={(e) => set(i, { refLine: e.target.value ? { kind: e.target.value as "target" | "constant" | "average", value: p.refLine?.value, label: p.refLine?.label } : null })} className="w-full">
                  <NativeSelectOption value="">No reference line</NativeSelectOption>
                  <NativeSelectOption value="target">Target</NativeSelectOption>
                  <NativeSelectOption value="average">Average</NativeSelectOption>
                  <NativeSelectOption value="constant">A fixed value</NativeSelectOption>
                </NativeSelect>
                {p.refLine?.kind === "constant" && <Input aria-label="Reference value" type="number" step="any" value={p.refLine.value ?? ""} onChange={(e) => set(i, { refLine: { kind: "constant", label: p.refLine?.label, value: Number(e.target.value) } })} />}
              </div>
            )}
          </fieldset>
        );
      })}
      <Button type="button" variant="ghost" size="sm" onClick={() => onChange([...panels, { type: "period-bars", metricIds: panels.at(-1)?.metricIds ?? [], measure: "pct-yoy", periods: 6, highlight: "last" }])} className="text-muted-foreground">
        <Plus aria-hidden data-icon="inline-start" /> Add panel
      </Button>
    </div>
  );
}

const RULES: { id: Extract<Anchor, { type: "rule" }>["rule"]; label: string }[] = [
  { id: "max", label: "the highest" }, { id: "min", label: "the lowest" }, { id: "last", label: "the last" }, { id: "first", label: "the first" }, { id: "largest-step", label: "the largest step" },
];

/** Annotations attach to what they are about: a rule, a period or a row (GLOSSARY: Annotation). */
function Annotations({ value, onChange, periods, rows, bridge, labelFor }: { value: Annotation[]; onChange: (a: Annotation[]) => void; periods: string[]; rows: string[]; bridge: boolean; labelFor: (p: string) => string }) {
  const set = (i: number, patch: Partial<Annotation>) => onChange(value.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  const anchorKey = (a: Anchor) => (a.type === "rule" ? `rule:${a.rule}` : a.type === "period" ? `period:${a.period}` : `row:${a.label}`);
  const parseAnchor = (k: string): Anchor => {
    const [t, ...rest] = k.split(":");
    const v = rest.join(":");
    return t === "rule" ? { type: "rule", rule: v as never } : t === "period" ? { type: "period", period: v } : { type: "row", label: v };
  };
  return (
    <div className="space-y-1.5">
      {value.map((a, i) => (
        <div key={i} className="space-y-1 rounded-[var(--radius-control)] bg-muted p-1.5">
          <div className="grid grid-cols-[6rem_1fr_auto] gap-1">
            <NativeSelect aria-label="Kind" value={a.kind} onChange={(e) => set(i, { kind: e.target.value as Annotation["kind"] })} className="w-full">
              <NativeSelectOption value="callout">Callout</NativeSelectOption>
              <NativeSelectOption value="ring">Ring</NativeSelectOption>
              <NativeSelectOption value="note">Note</NativeSelectOption>
            </NativeSelect>
            <NativeSelect aria-label="Attached to" value={anchorKey(a.anchor)} onChange={(e) => set(i, { anchor: parseAnchor(e.target.value) })} className="w-full">
              <NativeSelectOptGroup label="Follows the data">
                {RULES.filter((r) => bridge || r.id !== "largest-step").map((r) => <NativeSelectOption key={r.id} value={`rule:${r.id}`}>{r.label}</NativeSelectOption>)}
              </NativeSelectOptGroup>
              {!bridge && periods.length > 0 && <NativeSelectOptGroup label="A period">{periods.map((p) => <NativeSelectOption key={p} value={`period:${p}`}>{labelFor(p)}</NativeSelectOption>)}</NativeSelectOptGroup>}
              {rows.length > 0 && <NativeSelectOptGroup label="A row">{rows.map((r) => <NativeSelectOption key={r} value={`row:${r}`}>{r}</NativeSelectOption>)}</NativeSelectOptGroup>}
            </NativeSelect>
            <Button type="button" variant="ghost" size="icon" aria-label="Remove annotation" onClick={() => onChange(value.filter((_, j) => j !== i))} className="text-muted-foreground"><Trash2 aria-hidden /></Button>
          </div>
          {a.kind !== "ring" && (
            <div className="flex items-center gap-1.5">
              <Input aria-label="Text" value={a.text ?? ""} placeholder="e.g. Booking error, corrected" onChange={(e) => set(i, { text: e.target.value })} />
              {a.kind === "callout" && <label className={cn(tick, "shrink-0")}><Checkbox checked={a.arrow !== false} onCheckedChange={(on) => set(i, { arrow: on === true })} /> Arrow</label>}
            </div>
          )}
        </div>
      ))}
      <Button type="button" variant="ghost" size="sm" onClick={() => onChange([...value, { kind: "callout", anchor: { type: "rule", rule: bridge ? "largest-step" : "max" }, text: "", arrow: true }])} className="text-muted-foreground">
        <Plus aria-hidden data-icon="inline-start" /> Add annotation
      </Button>
    </div>
  );
}
