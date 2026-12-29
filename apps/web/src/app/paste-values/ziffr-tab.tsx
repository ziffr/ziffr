"use client";
// The Ziffr tab on Paste values (spec 0146; GLOSSARY: Metric, Observation): the example workbook to download and three
// plain lines on filling it, and the numbers a paste names that Ziffr does not know, each ticked to be created.
import { format, subMonths } from "date-fns";
import { Button } from "@/components/ui/button";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { NativeSelect } from "@/components/ui/native-select";
import type { NewNumber } from "@ziffr/core/paste-new";
import type { Period } from "@ziffr/core/types";
import { PHONE_BUTTON } from "@/app/setup/phone";

const OFTEN: Record<Period, string> = { day: "Every day", week: "Every week", month: "Every month", quarter: "Every quarter", year: "Every year" };

/** Makes and downloads a workbook with a Ziffr tab: example names, last month, and empty values to point at one's own. */
async function downloadExample() {
  const XLSX = await import("xlsx");
  const month = format(subMonths(new Date(), 1), "yyyy-MM");
  const sheet = XLSX.utils.aoa_to_sheet([["Name", "Period", "Value"], ["Cash in bank", month, ""], ["Revenue", month, ""], ["Open orders", month, ""]]);
  sheet["!cols"] = [{ wch: 24 }, { wch: 12 }, { wch: 14 }];
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Ziffr");
  XLSX.writeFile(book, "ziffr-example.xlsx");
}

/** How to fill the Ziffr tab, with the example to download. */
export function ZiffrTabHelp() {
  return (
    <div className="space-y-2 text-sm">
      <p className="font-medium">Using Excel? Make one tab for Ziffr.</p>
      <ol className="list-decimal space-y-1 pl-5">
        <li>In your workbook, add a new tab.</li>
        <li>Name it Ziffr.</li>
        <li>Next to each name and month, type = and click the number where it already is.</li>
      </ol>
      <p className="text-muted-foreground">Save it, then drop it here. Only the Ziffr tab is sent. In Google Sheets, choose File, Download, Microsoft Excel first.</p>
      <Button type="button" variant="outline" className={PHONE_BUTTON} onClick={() => void downloadExample()}>Download an example tab</Button>
    </div>
  );
}

/** The names Ziffr does not know, each with a tick to create it and how often it is collected. */
export function NewNumbers({ numbers, skipped, periods, mayNotCreate, disabled, onSkip, onPeriod }: {
  numbers: NewNumber[]; skipped: Set<string>; periods: Record<string, Period>; mayNotCreate: boolean; disabled: boolean;
  onSkip: (name: string, skip: boolean) => void; onPeriod: (name: string, period: Period) => void;
}) {
  if (!numbers.length) return null;
  return (
    <div className="stock space-y-3 rounded-[var(--radius-card)] p-4">
      <h2 className="font-medium">New to Ziffr</h2>
      {mayNotCreate && <p className="text-sm">You may not create numbers in this Workspace. Ask an Owner or Admin to create these: {numbers.map((n) => n.name).join(", ")}.</p>}
      {!mayNotCreate && (
        <ul className="space-y-2">
          {numbers.map((n) => {
            const some = n.values.length > 0;
            return (
              <li key={n.name} className="text-sm">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <label className="inline-flex min-h-11 min-w-0 items-center gap-2 sm:min-h-0">
                    <NativeCheckbox checked={some && !skipped.has(n.name)} disabled={disabled || !some} onChange={(e) => onSkip(n.name, !e.target.checked)} />
                    <span className="min-w-0 break-words">Create <strong>{n.name}</strong></span>
                  </label>
                  <NativeSelect aria-label={`How often ${n.name} is collected`} className="w-auto text-base sm:text-sm" value={periods[n.name] ?? n.period} disabled={disabled || !some} onChange={(e) => onPeriod(n.name, e.target.value as Period)}>
                    {(Object.keys(OFTEN) as Period[]).map((p) => <option key={p} value={p}>{OFTEN[p]}</option>)}
                  </NativeSelect>
                  <span className="text-muted-foreground">{n.values.length} value{n.values.length === 1 ? "" : "s"}</span>
                </div>
                {n.refused.map((r) => <p key={r.place} className="text-destructive">Cell {r.place} is not sent. {r.why}</p>)}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
