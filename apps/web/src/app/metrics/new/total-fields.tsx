"use client";
// "Calculated from other Metrics" by adding up a group (GLOSSARY: Total; spec 0058, "Team totals"), inside step 3 of
// "New metric". Only the choices the core listed come here (id, name, period, unit, format, Aggregation). Once one is
// picked, only those that go with it can be added; the core checks all of it again.
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import Link from "next/link";
import type { YearStart } from "@ziffr/core/periods";
import { PERIOD_LABEL } from "@ziffr/core/periods";
import { partsProblem, TOTAL_MAX_PARTS } from "@ziffr/core/total-rules";
import type { TotalChoice } from "@ziffr/core/total-page";
import { Label } from "@/components/ui/label";
import { periodChoices } from "../period-choices";

/** The Metrics to add up, from when they count and where the target comes from. */
export function TotalFields({ choices, yearStart, today, picked, onPicked, targets, onTargets }: {
  choices: TotalChoice[]; yearStart: YearStart; today: string;
  picked: number[]; onPicked: (picked: number[]) => void; targets: string; onTargets: (targets: string) => void;
}) {
  const chosen = choices.filter((c) => picked.includes(c.id));
  const first = chosen[0];
  const fits = (c: TotalChoice) => !first || picked.includes(c.id) || !partsProblem([{ ...first, formula: null }, { ...c, formula: null }]);
  const full = picked.length >= TOTAL_MAX_PARTS;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">A total takes its unit, period and format from the Metrics it adds up, and keeps the name and description you gave.</p>
        <section className="stock rounded-[var(--radius-card)] p-5">
          <h3 className="mb-1 font-medium">Which Metrics does it add up?</h3>
          <p className="mb-4 text-xs text-muted-foreground">Metrics you own or edit that share a period, unit, number format and Aggregation. You can add and end them later. Whoever you share the total with sees a period&rsquo;s sum only if they may see every Metric counted in it.</p>
          {choices.length === 0 ? (
            <p role="status" className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--muted)] p-4 text-sm">
              You have no Metric to add up yet. <Link href="/metrics/new?scratch=1" className="underline">Make one first</Link>.
            </p>
          ) : (
            <ul className="max-h-96 divide-y divide-border overflow-y-auto">
              {choices.map((c) => (
                <li key={c.id}>
                  <label className="flex min-h-11 items-center gap-3 py-1 text-sm has-disabled:text-muted-foreground">
                    <Checkbox
                      checked={picked.includes(c.id)} disabled={!picked.includes(c.id) && (!fits(c) || full)}
                      onCheckedChange={(v) => onPicked(v ? [...picked, c.id] : picked.filter((id) => id !== c.id))}
                    />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{c.name} <span className="text-muted-foreground">· {PERIOD_LABEL[c.period].toLowerCase()}{c.unit ? ` · ${c.unit}` : ""}</span></span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {first && (
            <div className="mt-4">
              <Label htmlFor="total-from" className="mb-1.5 block">Count them from</Label>
              <NativeSelect id="total-from" name="from" defaultValue="" className="w-full">
                <option value="">First period with a value</option>
                {periodChoices(first.period, yearStart, today).map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
              </NativeSelect>
            </div>
          )}
        </section>

        <section className="stock rounded-[var(--radius-card)] p-5">
          <h3 className="mb-4 font-medium">Target</h3>
          <RadioGroup aria-label="Where the target comes from" value={targets} onValueChange={(v) => onTargets(String(v))} className="gap-0 text-sm">
            <label className="flex min-h-11 items-center gap-3"><RadioGroupItem value="own" /> Its own target, such as the team’s quota</label>
            <label className="flex min-h-11 items-center gap-3"><RadioGroupItem value="parts" /> The targets of its Metrics, added up</label>
          </RadioGroup>
          {targets === "own" && <p className="mt-2 text-xs text-muted-foreground">The target is the one you gave in step 1.</p>}
        </section>
    </div>
  );
}
