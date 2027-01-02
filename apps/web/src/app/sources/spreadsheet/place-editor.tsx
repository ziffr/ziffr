"use client";
// One Place in a file being confirmed (spec 0147; GLOSSARY: Place in a file): the values as Ziffr would record them,
// which of the still open months to take, and, behind "Something looks wrong?", the other settings of the Place.
import type { ReactNode } from "react";
import { formatValue } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { ActualsRule, CellAddress, PlaceResult, PlaceSettings, SpreadsheetValue } from "@ziffr/core/spreadsheet-source";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Input } from "@/components/ui/input";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import { CARD, periodText, periodWord, type ScreenMetric } from "./shared";

/** Which of the months that are still open may be offered, and what the sheet gives to tell. */
export type PlansChoice = { today: string; leftOut: string | null; last: string | null; headings: boolean; flagLine: CellAddress | null };

/** A radio with its words and an example, tall enough to tap. */
function Choice({ name, checked, onPick, label, hint, testid, kind }: { name: string; checked: boolean; onPick: () => void; label: string; hint?: string; testid?: string; kind?: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1 text-sm">
      <RadioGroup name={name} value={checked ? "on" : ""} onValueChange={onPick} className="mt-0.5 w-auto shrink-0">
        <RadioGroupItem value="on" className="size-5" data-testid={testid} data-kind={kind} />
      </RadioGroup>
      <span><span className="block">{label}</span>{hint && <span className="block text-muted-foreground">{hint}</span>}</span>
    </label>
  );
}

/** The card asking "Is this your <name>?", the plans question and "Something looks wrong?". */
export function PlaceEditor({ metric, at, shown, numberStyle, plans, needs, target, onChange, onActuals, onDateCell, onSave, onBack, wrong, onWrong, onRevert, children }: {
  metric: ScreenMetric;
  at: CellAddress;
  shown: { settings: PlaceSettings; result: PlaceResult } | null;
  numberStyle: NumberStyle;
  plans: PlansChoice | null;
  needs: { text: boolean; year: boolean; business: boolean; percent: boolean };
  target: string;
  onChange: (patch: Partial<PlaceSettings>) => void;
  onActuals: (rule: ActualsRule) => void;
  onDateCell: () => void;
  onSave: () => void;
  onBack: () => void;
  /** "Something looks wrong?" is shown instead of the preview. */
  wrong: boolean;
  onWrong: (open: boolean) => void;
  /** Leaves "Something looks wrong?" without what was changed there. */
  onRevert: () => void;
  children?: ReactNode;
}) {
  const settings = shown?.settings;
  const result = shown?.result;
  const preview: SpreadsheetValue[] = result?.ok ? result.preview : [];
  const shape = result?.ok ? result.place.shape : null;
  const word = periodWord(metric.period);
  const show = (v: number) => (settings?.percent ? `${v} %` : formatValue(metric, v, numberStyle));
  const line = shape === "single" ? "Ziffr reads this one cell each time." : `Ziffr reads the whole ${shape === "down" ? "column" : "row"}, one value per ${word}:`;
  return (
    <>
      {!wrong && <div className={CARD}>
        <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">Is this your {metric.name}?</h2>
        <p className="text-sm [overflow-wrap:anywhere]">You picked <strong>{at.tab}, cell {at.cell}</strong>. {result?.ok && line}</p>
        {result && !result.ok && <p role="alert" className="text-destructive">We cannot read a {word} there. Pick another cell, or look under “Something looks wrong?”.</p>}
        {preview.length > 0 && (
          <ul className="flex max-h-56 flex-col overflow-auto">
            {preview.map((v, i) => (
              <li key={v.period} data-testid="spreadsheet-preview" data-metric={v.metricId} data-period={v.period} data-value={v.value} className="flex flex-wrap justify-between gap-x-4 border-b border-border py-2 last:border-0">
                <span>{periodText(v.period, settings!.periodLength)}</span>
                <span className={i === preview.length - 1 ? "font-bold tabular-nums" : "tabular-nums"}>{show(v.value)}</span>
              </li>
            ))}
          </ul>
        )}
        {result?.ok && preview.length === 0 && <p className="text-sm">There is no finished figure there yet.</p>}
        <p className="text-sm text-muted-foreground">Shown with your metric&apos;s unit and decimals. <Button type="button" data-testid="spreadsheet-wrong" aria-expanded={wrong} variant="link" className="h-auto min-h-11 p-0 align-baseline text-sm font-normal text-inherit underline" onClick={() => onWrong(true)}>Something looks wrong?</Button></p>
      </div>}

      {!wrong && plans && settings && (
        <fieldset className={CARD}>
          <legend className="sr-only">Which months to take</legend>
          <p className="font-medium">This {shape === "down" ? "column" : "row"} also has {word}s that are still plans. Which should Ziffr take?</p>
          <Choice name="plans" testid="spreadsheet-actuals" kind="up_to_last_completed" checked={settings.actuals.kind === "up_to_last_completed"} onPick={() => onActuals({ kind: "up_to_last_completed" })} label={`Only ${word}s that are already over`} hint={`Today is ${plans.today}${plans.last ? `, so up to ${plans.last}` : ""}.${plans.leftOut ? ` ${plans.leftOut} is left out.` : ""}`} />
          {plans.flagLine && <Choice name="plans" testid="spreadsheet-actuals" kind="flag_line" checked={settings.actuals.kind === "flag_line" || (settings.actuals.kind === "header_words" && !plans.headings)} onPick={() => onActuals({ kind: "flag_line", cell: plans.flagLine!, words: ["Actual"] })} label="Only columns where a line in the sheet says “Actual”" hint={`Row ${/\d+$/.exec(plans.flagLine.cell)?.[0]} of your sheet says Actual or Plan above each ${word}.`} />}
          {plans.headings && <Choice name="plans" testid="spreadsheet-actuals" kind="header_words" checked={settings.actuals.kind === "header_words"} onPick={() => onActuals({ kind: "header_words", words: ["Actual"] })} label="Only columns headed with a word such as “Actual”" hint="The headings of your sheet say which are actual figures." />}
        </fieldset>
      )}

      {wrong && settings && (
        <div className={CARD}>
          <h2 className="text-lg font-semibold">Something looks wrong?</h2>
          <fieldset data-testid="spreadsheet-scale">
            <legend className="text-sm font-medium">The numbers are too small or too big</legend>
            {([[1, "The sheet shows full amounts", "63,074.94 means " + formatValue(metric, 63074.94, numberStyle)], [1000, "The sheet shows thousands", "63 means " + formatValue(metric, 63000, numberStyle)], [1000000, "The sheet shows millions", "63 means " + formatValue(metric, 63000000, numberStyle)]] as const).map(([scale, label, hint]) => (
              <Choice key={scale} name="scale" checked={settings.scale === scale} onPick={() => onChange({ scale })} label={label} hint={hint} />
            ))}
          </fieldset>
          <fieldset data-testid="spreadsheet-sign">
            <legend className="text-sm font-medium">Plus or minus is the wrong way round</legend>
            <Choice name="sign" checked={settings.sign === 1} onPick={() => onChange({ sign: 1 })} label="Take the numbers as they are" hint={`−500 is recorded as ${formatValue(metric, -500, numberStyle)}`} />
            <Choice name="sign" checked={settings.sign === -1} onPick={() => onChange({ sign: -1 })} label="Turn them round" hint={`−500 in the sheet is recorded as ${formatValue(metric, 500, numberStyle)}, common for costs`} />
          </fieldset>
          {(needs.percent || settings.percent) && (
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <NativeCheckbox className="size-5" data-testid="spreadsheet-percent" checked={settings.percent} onChange={(e) => onChange({ percent: e.target.checked })} />
              A share such as 0.12 in the sheet means 12 %
            </label>
          )}
          {needs.text && (
            <label className="flex flex-col gap-1 text-sm">
              Some numbers are typed as text. How are they written?
              <NativeSelect className="h-11 max-w-60 text-base" value={settings.numberStyle ?? ""} onChange={(e) => onChange({ numberStyle: (e.target.value || undefined) as PlaceSettings["numberStyle"] })}>
                <option value="">Ziffr works it out</option>
                <option value="en">1,234.56</option>
                <option value="de">1.234,56</option>
                <option value="fr">1 234,56</option>
                <option value="ch">1’234.56</option>
              </NativeSelect>
            </label>
          )}
          {needs.year && (
            <label className="flex flex-col gap-1 text-sm">
              Which year is it? The sheet does not say.
              <Input className="h-11 max-w-40 text-base" inputMode="numeric" value={settings.year ?? ""} onChange={(e) => onChange({ year: Number(e.target.value.replace(/\D/g, "").slice(0, 4)) || undefined })} />
            </label>
          )}
          {needs.business && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <label className="flex flex-col gap-1 text-sm">
                Your business year as the sheet names it
                <Input className="h-11 text-base" placeholder="FY26" value={settings.fiscalYear?.label ?? ""} onChange={(e) => onChange({ fiscalYear: e.target.value ? { label: e.target.value, starts: settings.fiscalYear?.starts ?? `${new Date().getFullYear()}-01-01` } : undefined })} />
              </label>
              {settings.fiscalYear && (
                <label className="flex flex-col gap-1 text-sm">
                  Its first day
                  <Input type="date" className="h-11 text-base" value={settings.fiscalYear.starts} onChange={(e) => e.target.value && onChange({ fiscalYear: { label: settings.fiscalYear!.label, starts: e.target.value } })} />
                </label>
              )}
            </div>
          )}
          {(shape === "single" || settings.dateRule) && (
            <fieldset>
              <legend className="text-sm font-medium">Only when there is just one cell you overwrite each time: which {word} is it for?</legend>
              <Choice name="daterule" checked={settings.dateRule?.kind === "last_completed"} onPick={() => onChange({ dateRule: { kind: "last_completed" } })} label={`The ${word} that has just ended`} hint={metric.period === "month" ? "If you upload on 5 January, it counts for December" : undefined} />
              <Choice name="daterule" checked={settings.dateRule?.kind === "current"} onPick={() => onChange({ dateRule: { kind: "current" } })} label={`The ${word} we are in`} hint={metric.period === "month" ? "If you upload on 5 January, it counts for January" : undefined} />
              <Choice name="daterule" checked={settings.dateRule?.kind === "cell"} onPick={onDateCell} label="A date in the sheet says which" hint="You click that cell next" />
              {target === "dateCell" && <p role="status" className="text-sm font-medium">Now click the cell with the date.</p>}
            </fieldset>
          )}
          <div className="flex flex-wrap justify-between gap-2">
            <Button type="button" variant="outline" className="h-11" onClick={onRevert}>Back</Button>
            <Button type="button" className="h-11" onClick={() => onWrong(false)}>Use these settings</Button>
          </div>
        </div>
      )}
      {children}
      {!wrong && (
        <div className="flex flex-wrap justify-between gap-2">
          <Button type="button" variant="outline" className="h-11" onClick={onBack}>Back</Button>
          <Button type="button" className="h-11" data-testid="spreadsheet-save-place" disabled={!result?.ok} onClick={onSave}>Yes, that&apos;s right</Button>
        </div>
      )}
    </>
  );
}
