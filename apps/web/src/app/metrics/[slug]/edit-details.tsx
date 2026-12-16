"use client";
// Changing a Metric's description (GLOSSARY: Metric, Target Range, Polarity, In-period Aggregation, Aggregation): for its
// owner, in a dialog on the Description tab, opened there or by Edit in the page header (`?panel=edit`). The core checks the owner and every field, refuses a new period once the
// Metric has values, and keeps each change as a Version. The target range is read in the Workspace's Number Style by
// the core's one reader, and a number it cannot read is refused rather than dropped.
import { AggregationSelect } from "../new/aggregation-field";
import { FOLDING_NOTE, PERIOD_VALUE_HELP, PERIOD_VALUE_LABEL, PERIODS_ADD_UP_HELP, PERIODS_ADD_UP_LABEL } from "@/lib/period-words";
import { NativeSelect } from "@/components/ui/native-select";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { usePanel } from "@/lib/panel-param";
import { toast } from "sonner";
import { PencilLine } from "lucide-react";
import { updateMetricDetails } from "@/app/series-actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { POLARITY_LABEL, RULE_LABEL } from "@ziffr/core/format";
import type { Metric, Period, Polarity, SubmissionRule, UnitPosition } from "@ziffr/core/types";
import { NameField } from "../name-field";
import { UnitFields } from "../unit-fields";
import { CalculationNoteField } from "../calculation-note-field";
import { OtherNamesField } from "../other-names-field";
import { AskNoteField } from "../ask-note-field";
import { AttainmentMethodField } from "../attainment-method-field";
import type { AttainmentMethod } from "@ziffr/core/attainment-method";
import { PERIOD_LABEL } from "@ziffr/core/periods";
import { NUMBER_STYLE_MARKS, type NumberStyle } from "@ziffr/core/number-style";
import { readNumber } from "@ziffr/core/numbers";
import { otherNamesFromLines } from "@ziffr/core/other-names";
import { EDIT_PANEL } from "./edit-panel";

type M = Pick<Metric, "id" | "name" | "description" | "calculation_note" | "unit" | "unit_position" | "format" | "decimals" | "period" | "submission_rule" | "polarity" | "aggregation" | "target_min" | "target_max" | "formula" | "total" | "attainment_method" | "ask_note"> & { allowed_min?: number | null; allowed_max?: number | null };

/** "Edit details…" with the Metric's description as a form. `fixed` keeps the period as it is, and says why: the
 * Metric has values, or targets or projections by period. */
export function EditDetails({ metric, otherNames, fixed, money, numberStyle, attainmentMethod, allowedRange }: { metric: M; /** Set only for the Metric's owner while the Allowed range is on for people: whether nobody else could approve a value outside it. */ allowedRange?: { noApprover: boolean }; /** Its Other Names, read for someone who may change them. */ otherNames: string[]; fixed: "values" | "series" | null; money: { unit: string; unit_position: UnitPosition }; numberStyle: NumberStyle; attainmentMethod: AttainmentMethod }) {
  // In the address, so Edit in the page header opens the form on this tab; the dialog then takes the focus.
  const [open, setOpen] = usePanel(EDIT_PANEL);
  const [pending, start] = useTransition();
  const router = useRouter();
  // Empty is no target; anything else must read as a number, or nothing is saved.
  const num = (v: FormDataEntryValue | null) => {
    const s = String(v ?? "").trim();
    if (!s) return null;
    const n = readNumber(s, numberStyle);
    if (n === null) throw new Error(`“${s}” is not a number. Write it like ${numberStyle}.`);
    return n;
  };
  // Written with the style's decimal mark, so the field reads back as the same number.
  const shown = (v: number | null) => (v === null ? "" : String(v).replace(".", NUMBER_STYLE_MARKS[numberStyle].decimal));
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger className={buttonVariants({ variant: "outline", size: "sm" })}><PencilLine aria-hidden /> Edit details…</SheetTrigger>
      <SheetContent className="max-w-[min(34rem,100vw)] gap-0 p-0">
        <div className="border-b border-border px-5 py-4 pr-12"><SheetTitle className="leading-snug [overflow-wrap:anywhere]">Edit {metric.name}</SheetTitle></div>
        <form
          className="phone-fields flex min-h-0 flex-1 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            // Sent only while the field is shown: a closed field changes nothing.
            const others = f.get("other_names");
            start(async () => {
              try {
                const r = await updateMetricDetails(metric.id, {
                  name: String(f.get("name") ?? ""), description: String(f.get("description") ?? ""), calculationNote: String(f.get("calculation_note") ?? ""), otherNames: others === null ? undefined : otherNamesFromLines(String(others)), unit: String(f.get("unit") ?? ""), unitPosition: String(f.get("unit_position") ?? "after"),
                  format: String(f.get("format")), decimals: Number(f.get("decimals")), period: String(f.get("period") ?? metric.period),
                  submissionRule: metric.formula ? undefined : String(f.get("submission_rule")), polarity: String(f.get("polarity")),
                  aggregation: String(f.get("aggregation")), targetMin: num(f.get("target_min")), targetMax: num(f.get("target_max")),
                  attainmentMethod: String(f.get("attainment_method") ?? ""),
                  askNote: metric.formula || metric.total ? undefined : String(f.get("ask_note")),
                  ...(allowedRange && !metric.formula && !metric.total ? { allowedMin: num(f.get("allowed_min")), allowedMax: num(f.get("allowed_max")) } : {}),
                });
                if (isActionError(r)) { toast.error("Not saved", { description: r.error }); return; }
                toast.success("Saved");
                setOpen(false);
                router.refresh();
              } catch {
                toast.error("Not saved", { description: UNEXPECTED });
              }
            });
          }}
        >
          <div className="grid flex-1 gap-4 overflow-y-auto overscroll-contain px-5 py-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Label htmlFor="ed-name">Name</Label><NameField id="ed-name" defaultValue={metric.name} exceptMetricId={metric.id} /></div>
          <div className="sm:col-span-2"><Label htmlFor="ed-desc">Description</Label><Textarea id="ed-desc" name="description" defaultValue={metric.description ?? ""} maxLength={2000} rows={3} placeholder="What is it, and why does it matter?" /></div>
          <CalculationNoteField id="ed-calc" defaultValue={metric.calculation_note} className="sm:col-span-2" />
          <OtherNamesField id="ed-other-names" defaultValue={otherNames} className="sm:col-span-2" />
          <UnitFields format={metric.format} unit={metric.unit ?? ""} unitPosition={metric.unit_position} decimals={metric.decimals} money={money} numberStyle={numberStyle} idPrefix="ed" />
          <div>
            <Label htmlFor="ed-period">Period</Label>
            <NativeSelect id="ed-period" name="period" defaultValue={metric.period} disabled={Boolean(fixed)} className="w-full">
              {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => <option key={p} value={p}>{PERIOD_LABEL[p]}</option>)}
            </NativeSelect>
            {fixed && <p className="mt-1 text-xs text-muted-foreground">{fixed === "values" ? "Fixed once values exist; duplicate the Metric for another period." : "Fixed while it has targets or projections by period; remove them first."}</p>}
          </div>
          <div>
            <Label htmlFor="ed-pol">Which way is good</Label>
            <NativeSelect id="ed-pol" name="polarity" defaultValue={metric.polarity} className="w-full">
              {(["higher", "lower", "target"] as Polarity[]).map((p) => <option key={p} value={p}>{POLARITY_LABEL[p]}</option>)}
            </NativeSelect>
          </div>
          <div>
            <Label htmlFor="ed-agg">{PERIODS_ADD_UP_LABEL}</Label>
            <AggregationSelect id="ed-agg" defaultValue={metric.aggregation} help={PERIODS_ADD_UP_HELP} options={[{ value: "sum", label: "Sum" }, { value: "average", label: "Average" }, { value: "last", label: "Last value" }, { value: "none", label: "Does not combine" }]} />
          </div>
          <div><Label htmlFor="ed-tmin">Target from</Label><Input id="ed-tmin" name="target_min" inputMode="decimal" defaultValue={shown(metric.target_min)} placeholder="no lower target" /></div>
          <div><Label htmlFor="ed-tmax">Target up to</Label><Input id="ed-tmax" name="target_max" inputMode="decimal" defaultValue={shown(metric.target_max)} placeholder="no upper target" /></div>
          <p className="text-xs text-muted-foreground sm:col-span-2">This range applies to every period without its own target; targets for single periods are on the Targets tab.</p>
          {allowedRange && !metric.formula && !metric.total && (
            <>
              <div><Label htmlFor="ed-amin">Lowest allowed</Label><Input id="ed-amin" name="allowed_min" inputMode="decimal" defaultValue={shown(metric.allowed_min ?? null)} placeholder="no lowest" className="h-11 text-base md:h-9 md:text-sm" /></div>
              <div><Label htmlFor="ed-amax">Highest allowed</Label><Input id="ed-amax" name="allowed_max" inputMode="decimal" defaultValue={shown(metric.allowed_max ?? null)} placeholder="no highest" className="h-11 text-base md:h-9 md:text-sm" /></div>
              <p className="text-xs text-muted-foreground sm:col-span-2">A value outside this waits for someone&apos;s approval; nothing is lost. Widening the range lets values that waited in. Leave a box empty for no limit on that side.{allowedRange.noApprover && " Nobody else can approve yet: a value you send outside it has no one to ask, so share this Metric with someone who can."}</p>
            </>
          )}
          <AttainmentMethodField id="ed-attainment" value={metric.attainment_method} workspaceMethod={attainmentMethod} className="sm:col-span-2" />
          {!metric.formula && (
            <div className="sm:col-span-2">
              <Label htmlFor="ed-rule">{PERIOD_VALUE_LABEL}</Label>
              <NativeSelect id="ed-rule" name="submission_rule" defaultValue={metric.submission_rule} className="w-full">
                {(["overwrite", "reject", "add", "keep_both"] as SubmissionRule[]).map((r) => <option key={r} value={r}>{RULE_LABEL[r]}</option>)}
              </NativeSelect>
              <p className="mt-1 text-xs text-muted-foreground">{PERIOD_VALUE_HELP} {FOLDING_NOTE}</p>
            </div>
          )}
          {!metric.formula && !metric.total && <AskNoteField id="ed-ask-note" value={metric.ask_note} className="sm:col-span-2" />}
          </div>
          {/* Stays in view while the fields scroll; on a phone it clears the sheet's own edge. */}
          <div className="flex justify-end gap-2 border-t border-border bg-background px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={pending}>Save</Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  );
}
