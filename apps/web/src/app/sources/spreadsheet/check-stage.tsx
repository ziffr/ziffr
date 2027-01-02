"use client";
// The check before saving (spec 0147; GLOSSARY: Spreadsheet Source): every value as Ziffr would record it, beside the
// figure it replaces, the held figures with their reason and a one-click fix, and the one button that saves.
import { formatValue } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { HeldFigure, Place, SpreadsheetValue } from "@ziffr/core/spreadsheet-source";
import { PHONE_BUTTON } from "@/app/setup/phone";
import { Button } from "@/components/ui/button";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { CARD, periodText, type ScreenMetric } from "./shared";

/** Held figures a person may let through by ticking them. */
const TICKABLE = new Set(["struck_through", "formula_zero", "single_period_unconfirmed", "single_unchanged_without_date"]);

const keyOf = (v: { metricId: number; period: string | null }) => `${v.metricId}|${v.period}`;

/** The values to save and what is held. */
export function CheckStage({ values, held, places, metrics, previous, numberStyle, draft, fileName, picked, ticked, onTicked, busy, onFix, onSend, onBack, onRepick }: {
  values: (SpreadsheetValue & { change: "new" | "same" | "correction" })[];
  held: HeldFigure[];
  places: Place[];
  metrics: ScreenMetric[];
  /** What this person may see of the figures already recorded; the old value of a corrected one is taken from here. */
  previous: SpreadsheetValue[];
  numberStyle: NumberStyle;
  /** The Metric is not saved yet. */
  draft: boolean;
  fileName: string;
  /** Where in the file the one number was picked, such as "tab Monthly, row 2". */
  picked?: string;
  ticked: string[];
  onTicked: (update: (ticked: string[]) => string[]) => void;
  busy: boolean;
  onFix: (metricId: number) => void;
  onSend: () => void;
  onBack: () => void;
  onRepick?: () => void;
}) {
  const placeOf = (metricId: number) => places.find((p) => p.metricId === metricId);
  const lengthOf = (metricId: number) => placeOf(metricId)?.settings.periodLength ?? "month";
  const metricOf = (metricId: number) => metrics.find((m) => m.id === metricId);
  const nameOf = (metricId: number) => metricOf(metricId)?.name ?? "A number";
  const show = (metricId: number, v: number) => {
    const m = metricOf(metricId);
    return !m ? String(v) : placeOf(metricId)?.settings.percent ? `${v} %` : formatValue(m, v, numberStyle);
  };
  const one = new Set(values.map((v) => v.metricId)).size === 1 ? metricOf(values[0].metricId) : undefined;
  const count = values.length === 1 ? "1 value" : `${values.length} values`;
  return (
    <>
      {held.length > 0 && (
        <div className={CARD}>
          <h2 className="text-lg font-semibold">Not sent, please look</h2>
          <ul className="flex flex-col gap-3">
            {held.map((h) => (
              <li key={`${keyOf(h)}|${h.reason}`} data-testid="spreadsheet-held" data-metric={h.metricId} data-period={h.period ?? ""} data-code={h.reason} className="flex flex-col gap-2 border-b border-border pb-3 last:border-0 last:pb-0">
                <p className="[overflow-wrap:anywhere]"><span className="font-medium">{nameOf(h.metricId)}{h.period ? `, ${periodText(h.period, lengthOf(h.metricId))}` : ""}.</span> {h.message}</p>
                {TICKABLE.has(h.reason) && h.period && (
                  <label className="flex min-h-11 items-center gap-3 text-sm">
                    <NativeCheckbox className="size-5" data-testid="spreadsheet-confirm-held" checked={ticked.includes(keyOf(h))} onChange={(e) => { const on = e.target.checked; onTicked((t) => (on ? [...t, keyOf(h)] : t.filter((k) => k !== keyOf(h)))); }} />
                    Yes, send it for {periodText(h.period, lengthOf(h.metricId))}
                  </label>
                )}
                <Button type="button" variant="outline" className={`${PHONE_BUTTON} sm:self-start`} data-testid="spreadsheet-fix" onClick={() => onFix(h.metricId)}>Show where it is now</Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className={CARD}>
        <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">{values.length === 0 ? "There is nothing to save from this file." : `Save ${one ? `“${one.name}” with these` : "these"} ${count}?`}</h2>
        {draft && <p className="text-sm">Nothing has been saved yet.</p>}
        <ul className="flex flex-col">
          {values.map((v) => {
            const old = v.change === "correction" ? previous.find((p) => p.metricId === v.metricId && p.period === v.period) : undefined;
            return (
              <li key={keyOf(v)} data-testid="spreadsheet-value" data-metric={v.metricId} data-period={v.period} data-value={v.value} data-change={v.change} className="flex flex-wrap justify-between gap-x-4 border-b border-border py-2 last:border-0">
                <span className="[overflow-wrap:anywhere]">{one ? "" : `${nameOf(v.metricId)}, `}{periodText(v.period, lengthOf(v.metricId))}</span>
                <span className="tabular-nums">
                  {old && <><span className="text-muted-foreground">now {show(v.metricId, old.value)}</span> <span aria-hidden>→</span> <span className="sr-only">new </span></>}
                  <span className={old ? "font-bold" : undefined}>{show(v.metricId, v.value)}</span>
                  {v.change === "same" && <span className="text-sm text-muted-foreground"> no change</span>}
                </span>
              </li>
            );
          })}
        </ul>
        {one && (
          <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
            From {fileName}{picked ? `, ${picked}` : ""}. {onRepick && <Button type="button" variant="link" className="h-auto min-h-11 p-0 align-baseline text-sm font-normal text-inherit underline" onClick={onRepick}>Pick another cell</Button>}
          </p>
        )}
        {draft && <p className="text-sm text-muted-foreground">Ziffr will not email you for this metric. The values come from your file.</p>}
      </div>
      <div className="flex flex-wrap justify-between gap-2">
        <Button type="button" variant="outline" className="h-11" onClick={onBack}>Back</Button>
        <Button type="button" className="h-11" data-testid="spreadsheet-send" disabled={busy || values.length === 0} onClick={onSend}>{draft ? `Save metric and ${count}` : `Save ${count}`}</Button>
      </div>
    </>
  );
}
