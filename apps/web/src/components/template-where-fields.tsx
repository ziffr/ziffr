"use client";
// Where the numbers are (spec 0130; GLOSSARY: Automation Template, Feed): the few lines a template asks for besides the Metrics, such as the
// Google Sheet link and its tab name, shown under the template's row and sent with the download, which writes them into the file. The core
// cuts every answer to its shape again (a pasted Google Sheets link becomes its id there); blank is allowed and says so.
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { TemplateAsk } from "@ziffr/core/feed-template-where";

/** The inputs for one template's asks; nothing when it asks for nothing. `idPrefix` keeps the labels of two lists apart. */
export function TemplateWhereFields({ asks, value, onChange, idPrefix }: { asks: TemplateAsk[]; value: Record<string, string>; onChange: (next: Record<string, string>) => void; idPrefix: string }) {
  if (!asks.length) return null;
  return (
    <fieldset className="space-y-2 rounded-[var(--radius-control)] bg-muted/50 p-3">
      <legend className="px-1 text-sm font-medium">Where the numbers are</legend>
      {asks.map((a) => (
        <Field key={a.field}>
          <FieldLabel htmlFor={`${idPrefix}-${a.field}`}>{a.label}</FieldLabel>
          <Input id={`${idPrefix}-${a.field}`} className="h-11 text-base md:h-9 md:text-sm" value={value[a.field] ?? ""} maxLength={400} placeholder={a.placeholder} autoComplete="off" onChange={(e) => onChange({ ...value, [a.field]: e.target.value })} />
          <p className="text-xs text-muted-foreground">{a.hint}</p>
        </Field>
      ))}
      <p className="text-xs text-muted-foreground">Leave a line empty to fill it in in n8n instead; Check my setup then tells you it is still open. Ziffr keeps these with the Feed.</p>
    </fieldset>
  );
}
