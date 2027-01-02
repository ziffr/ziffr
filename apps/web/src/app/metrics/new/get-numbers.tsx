"use client";
// Step 3 of "New metric", "How do you get the value?" (GLOSSARY: Submitter, Feed, Derived Metric, Total): four ways,
// each with its own fields. A way that is not chosen is a disabled fieldset, so it posts and requires nothing while what
// was chosen in it stays. Only the choices a Rating supports are offered for one: the core takes it no Feed and no
// calculation.
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { PickerTemplate } from "@/components/template-picker";
import type { FormulaChoice } from "@ziffr/core/derived-metrics";
import type { TotalChoice } from "@ziffr/core/total-page";
import type { YearStart } from "@ziffr/core/periods";
import { DerivedFields } from "./derived-fields";
import { ExtraDetails } from "./extra-details";
import type { ExtraChoices } from "./extra-settings";
import { TotalFields } from "./total-fields";
import { WhoSendsIt, type Sender } from "./who-sends-it";
import type { AskMe } from "./ask-me-words";
import type { PeopleOutlook } from "@ziffr/core/waiting-submitters";

/** How the number arrives. */
export type Source = "someone" | "spreadsheet" | "system" | "calculated";
/** The two ways of calculating: a formula (Derived Metric) or a Total. */
export type Way = "formula" | "total";

const SOURCES: { id: Source; title: string; hint: string }[] = [
  { id: "someone", title: "Someone sends it", hint: "You or colleagues are asked for it" },
  { id: "spreadsheet", title: "From a spreadsheet", hint: "Excel file or Google Sheet" },
  { id: "system", title: "From a system", hint: "CRM, workflow tool, database" },
  { id: "calculated", title: "Calculated from other Metrics", hint: "A formula, or a total of a group" },
];

/** What step 3 needs from the page: names and ids the person may see, nothing else. */
export type GetNumbersData = {
  people: Sender[];
  submitters: string[];
  viewer: string;
  feeds: { id: string; name: string }[];
  mayCreateFeeds: boolean;
  templates: PickerTemplate[];
  demo: boolean;
  /** What "Ask me now, when I save" says. */
  askMe?: AskMe;
  /** What saving does for each person, and whether a new one may be named. */
  outlook?: PeopleOutlook;
  formulas: FormulaChoice[];
  totals: TotalChoice[];
  yearStart: YearStart;
  today: string;
  choices: ExtraChoices;
  /** A duplicate's Workflow, offered to keep. */
  workflow: { id: number; name: string } | null;
  /** A duplicate is not offered a calculation: it starts from the original's description of values people send. */
  isCopy: boolean;
  hidden: boolean;
};

/** The four choices and the fields of each; `moreOptions` are the settings of a Metric people or systems send values for. */
export function GetNumbers({ data, rating, source, onSource, way, onWay, formula, onFormula, picked, onPicked, targets, onTargets, moreOptions, noCalculation, firstNumber, onSends }: {
  data: GetNumbersData; rating: boolean; source: Source; onSource: (s: Source) => void; way: Way; onWay: (w: Way) => void;
  formula: string; onFormula: (f: string) => void; picked: number[]; onPicked: (p: number[]) => void;
  targets: string; onTargets: (t: string) => void; moreOptions: React.ReactNode;
  /** Leaves out "Calculated": in First Steps there is nothing to calculate from yet. */
  noCalculation?: boolean;
  /** Told whether saving sends a request to anyone. */
  onSends?: (sends: boolean) => void;
  /** Offers this period's number right here, for whoever sends it themself. */
  firstNumber?: boolean;
}) {
  const offered = SOURCES.filter((s) => (rating ? s.id === "someone" : s.id !== "calculated" || (!data.isCopy && !noCalculation)));
  const calculated = source === "calculated";
  const sent = !calculated && !rating;
  return (
    <div className="space-y-4">
      <RadioGroup name="get_by" aria-label="How you get the number" value={source} onValueChange={(v) => onSource(v as Source)}>
        {offered.map((s) => (
          <label key={s.id} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 has-data-checked:border-foreground has-data-checked:ring-1 has-data-checked:ring-foreground">
            <RadioGroupItem value={s.id} className="mt-1" />
            <span className="flex min-w-0 flex-col">
              <span className="font-medium">{s.title}</span>
              <span className="text-sm text-muted-foreground">{s.hint}</span>
            </span>
          </label>
        ))}
      </RadioGroup>
      {rating && <p className="text-sm text-muted-foreground">A Rating is given by people. It takes no spreadsheet or system, and it is not calculated.</p>}
      {source === "spreadsheet" && (
        <>
          <p className="text-sm text-muted-foreground">The Metric is created first, then you connect the spreadsheet. Nobody is asked: the values come from the spreadsheet. Until it is connected, you can enter values on the Metric&apos;s page.</p>
          <input type="hidden" name="submitters" value={data.viewer} />
        </>
      )}

      <fieldset disabled={source !== "someone" && source !== "system"} hidden={source !== "someone" && source !== "system"} className="stock min-w-0 rounded-[var(--radius-card)] p-5">
        <WhoSendsIt
          askMe={data.askMe} outlook={data.outlook} onSends={onSends}
          mode={source === "system" ? "feed" : "people"}
          people={data.people} initial={data.submitters} viewer={data.viewer}
          feeds={data.feeds} mayCreateFeeds={data.mayCreateFeeds} templates={data.templates} demo={data.demo}
        />
      </fieldset>

      {sent && data.workflow && (
        <label className="flex min-h-11 items-center gap-2 text-sm sm:min-h-0">
          <Checkbox name="workflow_id" value={String(data.workflow.id)} defaultChecked />
          Keep the Workflow {data.workflow.name}
        </label>
      )}

      {!rating && !data.isCopy && (
        <div hidden={!calculated} className="space-y-4">
          <ToggleGroup aria-label="How it is calculated" value={[way]} onValueChange={(v) => { if (v[0]) onWay(v[0] as Way); }} variant="outline" spacing={0}>
            <ToggleGroupItem value="formula" className="max-sm:min-h-11">Formula</ToggleGroupItem>
            <ToggleGroupItem value="total" className="max-sm:min-h-11">Total</ToggleGroupItem>
          </ToggleGroup>
          <fieldset disabled={!calculated || way !== "formula"} hidden={way !== "formula"} className="min-w-0 space-y-4">
            <DerivedFields choices={data.formulas} formula={formula} onFormula={onFormula} />
            <ExtraDetails kind="calculated" choices={data.choices}>
              <label className="flex min-h-11 items-center gap-3 text-sm sm:min-h-0">
                <NativeCheckbox name="hidden" value="1" defaultChecked={data.hidden} className="size-5 sm:size-4" />
                Hide from lists
              </label>
            </ExtraDetails>
          </fieldset>
          <fieldset disabled={!calculated || way !== "total"} hidden={way !== "total"} className="min-w-0 space-y-4">
            <TotalFields choices={data.totals} yearStart={data.yearStart} today={data.today} picked={picked} onPicked={onPicked} targets={targets} onTargets={onTargets} />
            <ExtraDetails kind="total" choices={data.choices} />
          </fieldset>
        </div>
      )}

      {rating ? (
        <ExtraDetails kind="rating" choices={data.choices} />
      ) : (
        <>
        {firstNumber && !rating && source === "someone" && (
          <div>
            <Label htmlFor="new-first-number" className="mb-1.5 block">This period’s value, if you send it yourself (optional)</Label>
            <Input id="new-first-number" name="first_number" type="number" step="any" inputMode="decimal" className="max-sm:text-base" />
            <p className="mt-1 text-xs text-muted-foreground">So your Dashboard has something to show. Leave it empty to send it later.</p>
          </div>
        )}
        <fieldset disabled={calculated} hidden={calculated} className="min-w-0">{moreOptions}</fieldset>
        </>
      )}
    </div>
  );
}
