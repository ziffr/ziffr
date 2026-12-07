"use client";
// Record as history on the Paste values screen (spec 0026; GLOSSARY: Import): one box per Metric the server offers it
// for, and one for all of them. It only ticks what is offered: who may record as history is the core's to decide, per
// Metric, when the paste is read and again when it is recorded.
import { NativeCheckbox } from "@/components/ui/native-checkbox";

// A whole row of 44 px to tap on a phone or by touch.
const ROW = "flex items-center gap-2 text-sm max-md:min-h-11 pointer-coarse:min-h-11";

/** The chosen Metrics with every offered one ticked, or unticked; a choice for a Metric not offered now stays. */
export function withAll(chosen: ReadonlySet<number>, offered: readonly number[], on: boolean): Set<number> {
  const next = new Set(chosen);
  for (const id of offered) if (on) next.add(id); else next.delete(id);
  return next;
}

/** The choice. `onChange` gets the whole next set once, so ticking all reads the paste once. */
export function HistoryChoice({ metrics, chosen, disabled, onChange }: { metrics: { id: number; name: string }[]; chosen: ReadonlySet<number>; disabled: boolean; onChange: (next: Set<number>) => void }) {
  const ids = metrics.map((m) => m.id);
  const ticked = ids.filter((id) => chosen.has(id)).length;
  return (
    <fieldset className="stock space-y-2 rounded-[var(--radius-card)] p-4">
      <legend className="px-1 text-sm font-medium">Record as history</legend>
      <p className="text-xs text-muted-foreground">No Unusual Value check, marked as imported. Only for past periods that have no value yet; the others are checked as usual.</p>
      {ids.length > 1 && (
        <label className={`${ROW} border-b pb-2 font-medium`}>
          <NativeCheckbox
            checked={ticked === ids.length} disabled={disabled}
            // A dash while only some are ticked: the browser has no attribute for it.
            ref={(el) => { if (el) el.indeterminate = ticked > 0 && ticked < ids.length; }}
            onChange={(e) => onChange(withAll(chosen, ids, e.target.checked))}
          />
          All {ids.length} Metrics below
        </label>
      )}
      {metrics.map((m) => (
        <label key={m.id} className={ROW}>
          <NativeCheckbox checked={chosen.has(m.id)} disabled={disabled} onChange={(e) => onChange(withAll(chosen, [m.id], e.target.checked))} />
          {m.name}
        </label>
      ))}
    </fieldset>
  );
}
