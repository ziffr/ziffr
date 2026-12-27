// The optional Automation Template beside a new or picked Feed (spec 0043; GLOSSARY: Automation Template, Feed): a
// select of the templates by name, saying which only fill a Metric of one period.
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

/** What the select needs of a template. */
export type TemplateChoice = { id: string; label: string; period: string | null };

/** "No template", or one of them. */
export function TemplateSelect({ id, name, value, onChange, templates }: { id: string; name?: string; value: string; onChange: (id: string) => void; templates: TemplateChoice[] }) {
  return (
    <NativeSelect id={id} name={name} value={value} onChange={(e) => onChange(e.target.value)} aria-label="Ready-made template" className="w-full">
      <NativeSelectOption value="">No template</NativeSelectOption>
      {templates.map((t) => <NativeSelectOption key={t.id} value={t.id}>{t.label}{t.period ? ` (${t.period}ly Metrics only)` : ""}</NativeSelectOption>)}
    </NativeSelect>
  );
}
