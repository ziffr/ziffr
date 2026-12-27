"use client";
// Where a sheet template reads from (spec 0043; GLOSSARY: Automation Template, Feed): the sheet's link or id, its tab and, for Excel, the
// table, asked in every place such a template is downloaded. The core checks the text before it goes into the file and keeps it with the Feed.
import { Input } from "@/components/ui/input";

/** What the person typed; a line left empty is filled from what the Feed already holds, else left for n8n. */
export type TemplateSheet = { id: string; tab: string; table?: string };

/** Nothing typed yet. */
export const NO_SHEET: TemplateSheet = { id: "", tab: "", table: "" };

const FIELD = "min-w-0 text-base md:text-sm max-md:h-11 pointer-coarse:h-11";

/** The fields for one template that reads a sheet. Only for templates the list marks with `sheet`. */
export function TemplateSheetFields({ templateId, value, onChange }: { templateId: string; value: TemplateSheet; onChange: (v: TemplateSheet) => void }) {
  const excel = templateId === "excel";
  return (
    <div className="grid min-w-0 gap-2">
      <label className="grid gap-1"><span className="text-xs font-medium">{excel ? "Workbook id (optional)" : "Sheet link or id (optional)"}</span><Input value={value.id} onChange={(e) => onChange({ ...value, id: e.target.value })} maxLength={300} className={FIELD} /></label>
      <label className="grid gap-1"><span className="text-xs font-medium">Tab name (optional)</span><Input value={value.tab} onChange={(e) => onChange({ ...value, tab: e.target.value })} maxLength={100} className={FIELD} /></label>
      {excel && <label className="grid gap-1"><span className="text-xs font-medium">Table name (optional)</span><Input value={value.table ?? ""} onChange={(e) => onChange({ ...value, table: e.target.value })} maxLength={255} className={FIELD} /></label>}
      <p className="text-xs text-muted-foreground">The tab name is written on the tab at the bottom of the sheet (a sheet made by File, Import is often called Untitled). Ziffr keeps these with the Feed for the next download; left empty, you fill them in n8n.</p>
    </div>
  );
}

/** What the downloaded file still asks for, by name; nothing when all is filled in. */
export function SheetStillOpen({ missing }: { missing?: string[] }) {
  return missing?.length ? <p role="status" className="text-xs font-medium">Still open in the file: {missing.join(", ").toLowerCase()}. Fill {missing.length === 1 ? "it" : "them"} in the Settings node in n8n, or give {missing.length === 1 ? "it" : "them"} here and download again.</p> : null;
}
