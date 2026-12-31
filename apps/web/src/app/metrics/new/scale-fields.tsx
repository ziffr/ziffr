"use client";
// The Scale of a new Rating, in step 1 of "New metric" (spec 0122; GLOSSARY: Rating, Scale, Step): a preset or a custom
// list of Steps. The Scale is fixed once the Metric exists; the core reads it all again.
import { SCALE_PRESETS } from "@ziffr/core/rating-presets";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";

/** The chosen preset id (or "custom") and the custom list as typed. */
export type Scale = { preset: string; rows: { label: string; value: string }[] };

/** What a new Rating's Scale starts as. */
export const START_SCALE: Scale = { preset: "1-5", rows: [{ label: "", value: "1" }, { label: "", value: "2" }] };

/** The preset list and, for your own list, a row per Step. */
export function ScaleFields({ scale: { preset, rows }, onChange }: { scale: Scale; onChange: (scale: Scale) => void }) {
  const setRows = (next: Scale["rows"]) => onChange({ preset, rows: next });
  const shown = preset === "custom" ? null : SCALE_PRESETS[preset as keyof typeof SCALE_PRESETS].steps;
  const field = "max-sm:min-h-11 max-sm:text-base";
  return (
    <div>
      <Label htmlFor="rating-scale" className="mb-1.5 block">Steps of the Scale</Label>
      <NativeSelect id="rating-scale" value={preset} onChange={(e) => onChange({ preset: e.target.value, rows })} className="w-full">
        {Object.entries(SCALE_PRESETS).map(([id, p]) => <option key={id} value={id}>{p.name}</option>)}
        <option value="custom">Your own list of Steps</option>
      </NativeSelect>
      {shown && <p className="mt-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">{shown.map((s) => s.label).join(", ")}</p>}
      {!shown && (
        <div className="mt-3 space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input aria-label={`Step ${i + 1} label`} value={r.label} maxLength={40} placeholder="Label" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} className={`${field} min-w-0 flex-1`} />
              <Input aria-label={`Step ${i + 1} number`} type="number" inputMode="decimal" step="any" value={r.value} placeholder="Not applicable" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} className={`${field} w-28`} />
              <Button type="button" variant="ghost" className="min-h-11 min-w-11" aria-label={`Remove step ${i + 1}`} disabled={rows.length <= 2} onClick={() => setRows(rows.filter((_, j) => j !== i))}>×</Button>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">Numbers rise from the first Step to the last. Leave the number empty for one “Not applicable” Step; it is left out of averages.</p>
          <Button type="button" variant="outline" className="min-h-11" disabled={rows.length >= 12} onClick={() => setRows([...rows, { label: "", value: String((Number(rows[rows.length - 1]?.value) || rows.length) + 1) }])}>Add a Step</Button>
        </div>
      )}
      <p className="mt-2 text-xs text-muted-foreground">The Scale can’t be changed later. To use another one, make a copy with a different Scale.</p>
    </div>
  );
}
