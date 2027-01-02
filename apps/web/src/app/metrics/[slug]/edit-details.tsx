"use client";
// Changing a Metric's description (GLOSSARY: Metric, Target Range, Polarity, In-period Aggregation, Aggregation): for its
// owner, in a dialog on the Description tab, opened there or by Edit in the page header (`?panel=edit`). The core checks the owner and every field, refuses a new period once the
// Metric has values, and keeps each change as a Version. The target range is read in the Workspace's Number Style by
// the core's one reader, and a number it cannot read is refused rather than dropped.
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { AggregationSelect } from "../new/aggregation-field";
import { FOLDING_NOTE, PERIOD_CHANGE_NOTE, PERIOD_VALUE_HELP, PERIOD_VALUE_LABEL, PERIODS_ADD_UP_HELP, PERIODS_ADD_UP_LABEL } from "@/lib/period-words";
import { NativeSelect } from "@/components/ui/native-select";
import { isActionError, Refused, shown as shownError, UNEXPECTED } from "@/lib/action-error";
import { useTransition, type ReactNode } from "react";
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
import type { Metric, Polarity, UnitPosition } from "@ziffr/core/types";
import { choiceOf, PERIOD_CHOICES } from "@ziffr/core/metric-choices";
import { NameField } from "../name-field";
import { UnitFields } from "../unit-fields";
import { CalculationNoteField } from "../calculation-note-field";
import { OtherNamesField } from "../other-names-field";
import { AskNoteField } from "../ask-note-field";
import { AttainmentMethodField } from "../attainment-method-field";
import type { AttainmentMethod } from "@ziffr/core/attainment-method";
import { PeriodOptions } from "@/components/period-options";
import { NUMBER_STYLE_MARKS, type NumberStyle } from "@ziffr/core/number-style";
import { readNumber } from "@ziffr/core/numbers";
import { otherNamesFromLines } from "@ziffr/core/other-names";
import { EDIT_PANEL } from "./edit-panel";

/** The rules of a Rating: one check-in per period, replaced or refused (the core's RATING_SUBMISSION_RULES; it refuses the others). */
const RATING_RULES = ["overwrite", "reject"] as const;

type M = Pick<Metric, "id" | "name" | "description" | "calculation_note" | "unit" | "unit_position" | "format" | "decimals" | "period" | "submission_rule" | "polarity" | "aggregation" | "target_min" | "target_max" | "formula" | "total" | "attainment_method" | "ask_note" | "accepts_future" | "in_period_aggregation"> & { allowed_min?: number | null; allowed_max?: number | null };

/** The parts of the form, one for each Edit, Change or Set button of the Settings tab. A part sends only its own fields;
 * the core leaves what is not sent as it is. "about" is the one Edit in the page header opens. */
export type EditPart = "about" | "number" | "rule" | "forecasts" | "note" | "range";

const PART: Record<EditPart, { button: string; title: string }> = {
  about: { button: "Edit", title: "Edit" },
  number: { button: "Edit", title: "How it is shown and judged:" },
  rule: { button: "Change", title: PERIOD_VALUE_LABEL + ":" },
  forecasts: { button: "Change", title: "Forecasts for later periods:" },
  note: { button: "Change", title: "Ask for a note:" },
  range: { button: "Set", title: "Accepted values:" },
};

/** One part of "Edit details" with the Metric's description as a form. `fixed` keeps the period as it is, and says why: the
 * Metric has values, or targets or projections by period. */
export function EditDetails({ part = "about", label, link = false, rating = false, metric, otherNames, fixed, money, numberStyle, attainmentMethod, allowedRange, inLists }: { part?: EditPart; /** The button's words where the part's own do not fit. */ label?: string; /** An underlined word inside a row, not a button. */ link?: boolean; /** A Rating: no unit, format, decimals, Aggregation, target or accepted values are asked (the core refuses them), and only the rules it takes are offered. */ rating?: boolean; metric: M; /** The switch "Hide from lists" for someone who may set it (drawn by the page, which knows who that is), otherwise nothing. */ inLists?: ReactNode; /** Set only for the Metric's owner while the Allowed range is on for people: whether nobody else could approve a value outside it. */ allowedRange?: { noApprover: boolean }; /** Its Other Names, read for someone who may change them. */ otherNames: string[]; fixed: "values" | "series" | null; money: { unit: string; unit_position: UnitPosition }; numberStyle: NumberStyle; attainmentMethod: AttainmentMethod }) {
  // In the address, so Edit in the page header opens the form on this tab; the dialog then takes the focus.
  const [open, setOpen] = usePanel(part === "about" ? EDIT_PANEL : `${EDIT_PANEL}-${part}`);
  const [pending, start] = useTransition();
  const router = useRouter();
  // Empty is no target; anything else must read as a number, or nothing is saved.
  const num = (v: FormDataEntryValue | null) => {
    const s = String(v ?? "").trim();
    if (!s) return null;
    const n = readNumber(s, numberStyle);
    if (n === null) throw new Refused(`“${s}” is not a number. Write it like ${numberStyle}.`);
    return n;
  };
  // Written with the style's decimal mark, so the field reads back as the same number.
  // A target with equal ends is one exact number: shown in "Target value", not in From and Up to.
  const exactTarget = metric.target_min !== null && metric.target_min === metric.target_max ? metric.target_min : null;
  const shown = (v: number | null) => (v === null ? "" : String(v).replace(".", NUMBER_STYLE_MARKS[numberStyle].decimal));
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger className={link ? "cursor-pointer underline max-md:min-h-11 pointer-coarse:min-h-11" : buttonVariants({ variant: "outline", size: "sm", className: "max-md:min-h-11 pointer-coarse:min-h-11" })} aria-label={`${label ?? PART[part].button}: ${part === "about" ? "about this Metric" : PART[part].title.replace(/:$/, "").toLowerCase()}`}>{!link && <PencilLine aria-hidden />} {label ?? PART[part].button}</SheetTrigger>
      <SheetContent size="wide" className="gap-0 p-0">
        <div className="border-b border-border px-5 py-4 pr-12"><SheetTitle className="leading-snug [overflow-wrap:anywhere]">{PART[part].title} {metric.name}</SheetTitle></div>
        <form
          className="phone-fields flex min-h-0 flex-1 flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            // Only the fields on this part are sent: what is not shown is left as it is.
            const text = (name: string) => (f.has(name) ? String(f.get(name)) : undefined);
            // One exact target: "Target value" is both ends of the Target Range, so it may not come with a different From or Up to.
            let targets: { targetMin: number | null; targetMax: number | null } | undefined;
            let allowed: { allowedMin: number | null; allowedMax: number | null } | undefined;
            try {
              if (f.has("target_min")) {
                const exact = num(f.get("target_value"));
                let targetMin = num(f.get("target_min"));
                let targetMax = num(f.get("target_max"));
                if (exact !== null) {
                  if ((targetMin !== null && targetMin !== exact) || (targetMax !== null && targetMax !== exact)) throw new Refused("Fill in either Target value or From and Up to, not both.");
                  targetMin = exact;
                  targetMax = exact;
                }
                targets = { targetMin, targetMax };
              }
              if (f.has("allowed_min")) allowed = { allowedMin: num(f.get("allowed_min")), allowedMax: num(f.get("allowed_max")) };
            } catch (err) {
              toast.error("Not saved", { description: shownError(err) });
              return;
            }
            const others = text("other_names");
            start(async () => {
              try {
                const r = await updateMetricDetails(metric.id, {
                  name: text("name"), description: text("description"), calculationNote: text("calculation_note"), otherNames: others === undefined ? undefined : otherNamesFromLines(others),
                  period: part === "number" ? String(f.get("period") ?? metric.period) : undefined, submissionRule: text("submission_rule"), polarity: text("polarity"),
                  askNote: text("ask_note"), acceptsFuture: part === "forecasts" ? f.get("accepts_future") === "on" : undefined,
                  unit: text("unit"), unitPosition: text("unit_position"), format: text("format"), decimals: f.has("decimals") ? Number(f.get("decimals")) : undefined,
                  aggregation: text("aggregation"), attainmentMethod: text("attainment_method"), ...targets, ...allowed,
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
          {part === "about" && (<>
          <div className="sm:col-span-2"><Label htmlFor="ed-name">Name</Label><NameField id="ed-name" defaultValue={metric.name} exceptMetricId={metric.id} /></div>
          <div className="sm:col-span-2"><Label htmlFor="ed-desc">Description</Label><Textarea id="ed-desc" name="description" defaultValue={metric.description ?? ""} maxLength={2000} rows={3} placeholder="What is it, and why does it matter?" /></div>
          <CalculationNoteField id="ed-calc" defaultValue={metric.calculation_note} className="sm:col-span-2" />
          <OtherNamesField id="ed-other-names" defaultValue={otherNames} className="sm:col-span-2" />
          </>)}
          {part === "number" && (<>
          {!rating && <UnitFields format={metric.format} unit={metric.unit ?? ""} unitPosition={metric.unit_position} decimals={metric.decimals} money={money} numberStyle={numberStyle} idPrefix="ed" />}
          <div>
            <Label htmlFor="ed-period">Period</Label>
            <NativeSelect id="ed-period" name="period" defaultValue={metric.period} disabled={Boolean(fixed)} className="w-full">
              <PeriodOptions />
            </NativeSelect>
            {fixed && <p className="mt-1 text-xs text-muted-foreground">{fixed === "values" ? "Fixed once values exist; duplicate the Metric for another period." : "Fixed while it has targets or planned values by period; remove them first."}</p>}
          </div>
          <div>
            <Label htmlFor="ed-pol">Which way is good</Label>
            <NativeSelect id="ed-pol" name="polarity" defaultValue={metric.polarity} className="w-full">
              {(["higher", "lower", "target"] as Polarity[]).map((p) => <option key={p} value={p}>{POLARITY_LABEL[p]}</option>)}
            </NativeSelect>
          </div>
          {!rating && (
            <>
          <div>
              <Label htmlFor="ed-agg">{PERIODS_ADD_UP_LABEL}</Label>
              <AggregationSelect id="ed-agg" defaultValue={metric.aggregation} help={PERIODS_ADD_UP_HELP} options={[{ value: "sum", label: "Sum" }, { value: "average", label: "Average" }, { value: "last", label: "Last value" }, { value: "none", label: "Does not combine" }]} />
            </div>
            <div className="sm:col-span-2">
              <h3 className="text-sm font-medium">Target</h3>
              <p className="text-xs text-muted-foreground">Use this when you know what a good value looks like: values inside it show green, outside it red. Give one exact number, or a lowest and a highest.</p>
            </div>
            <div className="sm:col-span-2"><Label htmlFor="ed-tval">Target value</Label><Input id="ed-tval" name="target_value" inputMode="decimal" defaultValue={exactTarget === null ? "" : shown(exactTarget)} placeholder="e.g. 100, for exactly 100" className="h-11 text-base md:h-9 md:text-sm" /></div>
            <div><Label htmlFor="ed-tmin">From</Label><Input id="ed-tmin" name="target_min" inputMode="decimal" defaultValue={exactTarget === null ? shown(metric.target_min) : ""} placeholder="no lower target" className="h-11 text-base md:h-9 md:text-sm" /></div>
            <div><Label htmlFor="ed-tmax">Up to</Label><Input id="ed-tmax" name="target_max" inputMode="decimal" defaultValue={exactTarget === null ? shown(metric.target_max) : ""} placeholder="no upper target" className="h-11 text-base md:h-9 md:text-sm" /></div>
            <p className="text-xs text-muted-foreground sm:col-span-2">This target applies to every period without a target of its own. Targets for single periods, and planned values for the future, are on the Targets tab.</p>
            <AttainmentMethodField id="ed-attainment" value={metric.attainment_method} workspaceMethod={attainmentMethod} className="sm:col-span-2" />
            </>
          )}
          </>)}
          {part === "range" && allowedRange && !metric.formula && !metric.total && (
            <>
              <p className="text-xs text-muted-foreground sm:col-span-2">Use this to catch typing mistakes: a value outside what you accept waits for someone&apos;s approval first. It is not the target.</p>
              <div><Label htmlFor="ed-amin">Lowest accepted</Label><Input id="ed-amin" name="allowed_min" inputMode="decimal" defaultValue={shown(metric.allowed_min ?? null)} placeholder="no lowest" className="h-11 text-base md:h-9 md:text-sm" /></div>
              <div><Label htmlFor="ed-amax">Highest accepted</Label><Input id="ed-amax" name="allowed_max" inputMode="decimal" defaultValue={shown(metric.allowed_max ?? null)} placeholder="no highest" className="h-11 text-base md:h-9 md:text-sm" /></div>
              <p className="text-xs text-muted-foreground sm:col-span-2">Nothing is lost. Widening the range lets values that waited in. Leave a box empty for no limit on that side.{allowedRange.noApprover && " Nobody else can approve yet: a value you send outside it has no one to ask, so share this Metric with someone who can."}</p>
            </>
          )}
          {part === "rule" && !metric.formula && (
            <div className="sm:col-span-2">
              <Label htmlFor="ed-rule">{PERIOD_VALUE_LABEL}</Label>
              <NativeSelect id="ed-rule" name="submission_rule" defaultValue={choiceOf(metric)} className="w-full">
                {(rating ? RATING_RULES : PERIOD_CHOICES).map((r) => <option key={r} value={r}>{RULE_LABEL[r]}</option>)}
              </NativeSelect>
              <p className="mt-1 text-xs text-muted-foreground">{PERIOD_VALUE_HELP} {FOLDING_NOTE}</p>
              {fixed === "values" && <p className="mt-1 text-xs text-muted-foreground">{PERIOD_CHANGE_NOTE}</p>}
            </div>
          )}
          {part === "note" && !metric.formula && !metric.total && <AskNoteField id="ed-ask-note" value={metric.ask_note} className="sm:col-span-2" />}
          {part === "forecasts" && !metric.formula && !metric.total && (
            <div className="sm:col-span-2">
              <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
                <NativeCheckbox name="accepts_future" defaultChecked={metric.accepts_future === true} className="size-5 sm:size-4" />
                Accepts forecasts for future periods
              </label>
              <p className="text-xs text-muted-foreground">People and programs can give a value up to 8 periods ahead and change it later. It is marked as a forecast and not judged against the target until an actual value replaces it.</p>
            </div>
          )}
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
