"use client";
// Where a sheet template reads from (spec 0043; GLOSSARY: Automation Template, Feed): the sheet's link or id, its tab and, for Excel, the
// table, asked in every place such a template is downloaded. The core checks the text before it goes into the file and keeps it with the Feed.
import { Input } from "@/components/ui/input";

/** What the person typed; a line left empty is filled from what the Feed already holds, else left for n8n. */
export type TemplateSheet = { id: string; tab: string; table?: string; cells?: Record<number, MetricCells> };
/** One Metric's cell, or its ranges of dates and values, as typed. */
export type MetricCells = { cell?: string; dates?: string; values?: string };

/** Nothing typed yet. */
export const NO_SHEET: TemplateSheet = { id: "", tab: "", table: "" };

const FIELD = "min-w-0 text-base md:text-sm max-md:h-11 pointer-coarse:h-11";

/** One labelled field of the cell part. */
function Field({ label, placeholder, value, onChange }: { label: string; placeholder: string; value: string; onChange: (v: string) => void }) {
  return <label className="grid min-w-0 gap-1"><span className="text-xs font-medium break-words">{label}</span><Input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} maxLength={150} autoCapitalize="off" autoCorrect="off" spellCheck={false} className={FIELD} /></label>;
}

/** The fields for one template that reads a sheet. Only for templates the list marks with `sheet`. Google Sheets and Excel
 * can also read single cells and ranges, asked per chosen Metric. */
export function TemplateSheetFields({ templateId, value, onChange, metrics = [] }: { templateId: string; value: TemplateSheet; onChange: (v: TemplateSheet) => void; metrics?: readonly { id: number; name: string }[] }) {
  const excel = templateId === "excel";
  const cellsToo = (excel || templateId === "google-sheets") && metrics.length > 0;
  const set = (id: number, part: Partial<MetricCells>) => onChange({ ...value, cells: { ...value.cells, [id]: { ...value.cells?.[id], ...part } } });
  return (
    <div className="grid min-w-0 gap-2">
      <label className="grid gap-1"><span className="text-xs font-medium">{excel ? "Workbook id (optional)" : "Sheet link or id (optional)"}</span><Input value={value.id} onChange={(e) => onChange({ ...value, id: e.target.value })} maxLength={300} className={FIELD} /></label>
      <label className="grid gap-1"><span className="text-xs font-medium">Tab name (optional)</span><Input value={value.tab} onChange={(e) => onChange({ ...value, tab: e.target.value })} maxLength={100} className={FIELD} /></label>
      {excel && <label className="grid gap-1"><span className="text-xs font-medium">Table name (optional)</span><Input value={value.table ?? ""} onChange={(e) => onChange({ ...value, table: e.target.value })} maxLength={255} className={FIELD} /></label>}
      <p className="text-xs text-muted-foreground">The tab name is written on the tab at the bottom of the sheet (a sheet made by File, Import is often called Untitled). Ziffr keeps these with the Feed for the next download; left empty, you fill them in n8n.</p>
      {cellsToo && (
        <details className="min-w-0">
          <summary className="flex min-h-11 cursor-pointer items-center text-xs font-medium">Read single cells instead of a table</summary>
          <div className="grid min-w-0 gap-3">
            <p className="text-xs text-muted-foreground">For numbers that stand anywhere in a sheet, formulas too. Write a cell with its tab, such as Summary!F17 or &apos;P&amp;L 2026&apos;!C4; the tab and table names above are then not needed. The number is read as it is stored: a cell showing 12 % gives 0.12. An empty cell, text or an error is left out and named in the run. Nothing is calculated, and the cells are only written into the file: Ziffr does not keep them.</p>
            {metrics.map((m) => (
              <fieldset key={m.id} className="grid min-w-0 gap-2">
                <legend className="mb-1 text-xs font-semibold break-words">{m.name}</legend>
                <Field label={`Cell for ${m.name}`} placeholder="Summary!F17" value={value.cells?.[m.id]?.cell ?? ""} onChange={(cell) => set(m.id, { cell })} />
                <p className="text-xs text-muted-foreground">Or its history, instead of one cell:</p>
                <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                  <Field label={`Dates for ${m.name}`} placeholder="Plan!B3:M3" value={value.cells?.[m.id]?.dates ?? ""} onChange={(dates) => set(m.id, { dates })} />
                  <Field label={`Values for ${m.name}`} placeholder="Plan!B7:M7" value={value.cells?.[m.id]?.values ?? ""} onChange={(values) => set(m.id, { values })} />
                </div>
              </fieldset>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

/** What the downloaded file still asks for, by name; nothing when all is filled in. */
export function SheetStillOpen({ missing }: { missing?: string[] }) {
  return missing?.length ? <p role="status" className="text-xs font-medium">Still open in the file: {missing.map((m) => m.charAt(0).toLowerCase() + m.slice(1)).join(", ")}. Fill {missing.length === 1 ? "it" : "them"} in the Settings node in n8n, or give {missing.length === 1 ? "it" : "them"} here and download again.</p> : null;
}
