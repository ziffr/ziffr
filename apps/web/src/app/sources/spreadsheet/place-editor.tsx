"use client";
// One Place in a file being shown or changed (spec 0147; GLOSSARY: Place in a file): the values as Ziffr would record
// them, and the settings of the Place, visible before it is saved.
import { useEffect, useRef } from "react";
import type { PlaceResult, PlaceSettings } from "@ziffr/core/spreadsheet-source";
import type { Period } from "@ziffr/core/types";
import { PHONE_BUTTON } from "@/app/setup/phone";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import { CARD, periodText, type ScreenMetric } from "./shared";

/** The panel for one Metric's Place. */
export function PlaceEditor({ metric, picked, shown, target, onChange, onDateCell, onSave, onClose }: {
  metric: ScreenMetric;
  picked: boolean;
  shown: { settings: PlaceSettings; result: PlaceResult } | null;
  target: string;
  onChange: (patch: Partial<PlaceSettings>) => void;
  onDateCell: () => void;
  onSave: () => void;
  onClose: () => void;
}) {
  const settings = shown?.settings;
  const preview = shown?.result.ok ? shown.result.preview : [];
  // On a phone the editor opens well below the button that was pressed.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { top.current?.scrollIntoView({ block: "nearest" }); }, [metric.id]);
  return (
    <div ref={top} className={CARD}>
      <h2 className="text-lg font-semibold [overflow-wrap:anywhere]">{metric.name}</h2>
      <p className="text-sm">{!picked ? "Tap the cell with the number, or the label of its row, in the file below." : "Is this right? These values are what Ziffr would record."}</p>
      {shown && !shown.result.ok && <p role="alert" className="text-destructive">We cannot read a period there. Tap another cell, or change the settings below.</p>}
      {preview.length > 0 && (
        <ul className="flex max-h-56 flex-col overflow-auto text-sm">
          {preview.map((v) => (
            <li key={v.period} data-testid="spreadsheet-preview" data-metric={v.metricId} data-period={v.period} data-value={v.value} className="flex justify-between gap-4 border-b border-border py-1 last:border-0">
              <span>{periodText(v.period, settings!.periodLength)}</span>
              <span className="tabular-nums">{v.value.toLocaleString("en-GB", { maximumFractionDigits: 6 })}{settings!.percent ? " %" : ""}</span>
            </li>
          ))}
        </ul>
      )}
      {shown?.result.ok && preview.length === 0 && <p className="text-sm">There is no finished figure there yet.</p>}
      {settings && (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <label className="flex flex-col gap-1 text-sm">
              The file counts in
              <NativeSelect className="h-11 text-base" data-testid="spreadsheet-scale" value={settings.scale} onChange={(e) => onChange({ scale: Number(e.target.value) as 1 | 1000 | 1000000 })}>
                <option value={1}>ones</option>
                <option value={1000}>thousands</option>
                <option value={1000000}>millions</option>
              </NativeSelect>
            </label>
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <NativeCheckbox className="size-5" data-testid="spreadsheet-sign" checked={settings.sign === -1} onChange={(e) => onChange({ sign: e.target.checked ? -1 : 1 })} />
              The file writes these with a minus, record them without
            </label>
            <label className="flex min-h-11 items-center gap-3 text-sm">
              <NativeCheckbox className="size-5" data-testid="spreadsheet-percent" checked={settings.percent} onChange={(e) => onChange({ percent: e.target.checked })} />
              This is a percentage
            </label>
          </div>
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-sm underline">More settings</summary>
            <div className="flex flex-col gap-3 pt-2">
              <label className="flex flex-col gap-1 text-sm">
                One figure per
                <NativeSelect className="h-11 max-w-60 text-base" value={settings.periodLength} onChange={(e) => onChange({ periodLength: e.target.value as Period })}>
                  {["day", "week", "month", "quarter", "year"].map((p) => <option key={p} value={p}>{p}</option>)}
                </NativeSelect>
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Numbers written as text use
                <NativeSelect className="h-11 max-w-60 text-base" value={settings.numberStyle ?? ""} onChange={(e) => onChange({ numberStyle: (e.target.value || undefined) as PlaceSettings["numberStyle"] })}>
                  <option value="">we work it out</option>
                  <option value="en">1,234.56</option>
                  <option value="de">1.234,56</option>
                  <option value="fr">1 234,56</option>
                  <option value="ch">1’234.56</option>
                </NativeSelect>
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Year, if the file does not say it
                <Input className="h-11 max-w-40 text-base" inputMode="numeric" value={settings.year ?? ""} onChange={(e) => onChange({ year: Number(e.target.value.replace(/\D/g, "").slice(0, 4)) || undefined })} />
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <label className="flex flex-col gap-1 text-sm">
                  Business year as the file names it
                  <Input className="h-11 text-base" placeholder="FY26" value={settings.fiscalYear?.label ?? ""} onChange={(e) => onChange({ fiscalYear: e.target.value ? { label: e.target.value, starts: settings.fiscalYear?.starts ?? `${new Date().getFullYear()}-01-01` } : undefined })} />
                </label>
                {settings.fiscalYear && (
                  <label className="flex flex-col gap-1 text-sm">
                    Its first day
                    <Input type="date" className="h-11 text-base" value={settings.fiscalYear.starts} onChange={(e) => e.target.value && onChange({ fiscalYear: { label: settings.fiscalYear!.label, starts: e.target.value } })} />
                  </label>
                )}
              </div>
              <label className="flex flex-col gap-1 text-sm">
                One figure that is written over each time
                <NativeSelect className="h-11 text-base" value={settings.dateRule?.kind ?? ""} onChange={(e) => {
                  const kind = e.target.value;
                  if (kind === "cell") onDateCell();
                  else onChange({ dateRule: kind ? { kind: kind as "current" | "last_completed" } : undefined });
                }}>
                  <option value="">No, there are several</option>
                  <option value="last_completed">Yes, for the last finished period</option>
                  <option value="current">Yes, for the period we are in</option>
                  <option value="cell">Yes, a date in the file says which</option>
                </NativeSelect>
              </label>
              {target === "dateCell" && <p role="status" className="text-sm font-medium">Now tap the cell with the date.</p>}
            </div>
          </details>
        </>
      )}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" className={PHONE_BUTTON} data-testid="spreadsheet-save-place" disabled={!shown?.result.ok} onClick={onSave}>Yes, save this</Button>
        <Button type="button" variant="outline" className={PHONE_BUTTON} onClick={onClose}>Not now</Button>
      </div>
    </div>
  );
}
