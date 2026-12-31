"use client";
// The check before sending (spec 0147; GLOSSARY: Spreadsheet Source): every value as Ziffr would record it, the held
// figures with their reason and a one-click fix, and Send.
import type { HeldFigure, Place, SpreadsheetValue } from "@ziffr/core/spreadsheet-source";
import { PHONE_BUTTON } from "@/app/setup/phone";
import { Button } from "@/components/ui/button";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { CARD, periodText } from "./shared";

/** Held figures a person may let through by ticking them. */
const TICKABLE = new Set(["struck_through", "formula_zero", "single_period_unconfirmed", "single_unchanged_without_date"]);

const keyOf = (v: { metricId: number; period: string | null }) => `${v.metricId}|${v.period}`;

/** The values to send and what is held. */
export function CheckStage({ values, held, places, nameOf, ticked, onTicked, busy, onFix, onSend, onBack }: {
  values: (SpreadsheetValue & { change: "new" | "same" | "correction" })[];
  held: HeldFigure[];
  places: Place[];
  nameOf: (metricId: number) => string;
  ticked: string[];
  onTicked: (update: (ticked: string[]) => string[]) => void;
  busy: boolean;
  onFix: (metricId: number) => void;
  onSend: () => void;
  onBack: () => void;
}) {
  const placeOf = (metricId: number) => places.find((p) => p.metricId === metricId);
  const lengthOf = (metricId: number) => placeOf(metricId)?.settings.periodLength ?? "month";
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
        <h2 className="text-lg font-semibold">Ready to send</h2>
        {values.length === 0 && <p>There is nothing to send from this file.</p>}
        <ul className="flex flex-col">
          {values.map((v) => (
            <li key={keyOf(v)} data-testid="spreadsheet-value" data-metric={v.metricId} data-period={v.period} data-value={v.value} data-change={v.change} className="flex flex-wrap justify-between gap-x-4 border-b border-border py-2 last:border-0">
              <span className="[overflow-wrap:anywhere]">{nameOf(v.metricId)}, {periodText(v.period, lengthOf(v.metricId))}</span>
              <span className="tabular-nums">{v.value.toLocaleString("en-GB", { maximumFractionDigits: 6 })}{placeOf(v.metricId)?.settings.percent ? " %" : ""} <span className="text-sm text-muted-foreground">{v.change === "new" ? "new" : v.change === "same" ? "no change" : "corrects an earlier figure"}</span></span>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" className={PHONE_BUTTON} data-testid="spreadsheet-send" disabled={busy || values.length === 0} onClick={onSend}>Send these values</Button>
        <Button type="button" variant="outline" className={PHONE_BUTTON} onClick={onBack}>Change where the numbers are</Button>
      </div>
    </>
  );
}
