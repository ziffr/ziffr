"use client";
// Choosing an Automation Template (GLOSSARY: Automation Template) where a Metric gets its Feed: a field saying which one is
// chosen, and a right-hand panel to search them, sorted into groups. A template that cannot fill the Metric's period goes to
// the bottom, greyed, with the reason. Only the public descriptions of the templates reach this; the core checks the choice again.
import { useState } from "react";
import { Search } from "lucide-react";
import { PERIOD_LABEL, PERIODS } from "@ziffr/core/periods";
import type { Period } from "@ziffr/core/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

/** What the picker shows of one template. */
export type PickerTemplate = { id: string; label: string; reads: string; needs: string; group: string; period: string | null; figures: { period: string | null }[] };

/** The groups in the order they are listed. "Anything else" stays at the bottom, whatever is searched. */
export const TEMPLATE_GROUPS = ["Spreadsheets and tables", "CRM", "Shop and billing", "Data warehouse", "Service desk", "Accounting and ERP", "Anything else"];
const ALWAYS = "Anything else";

/** The periods a template can fill, shortest first; empty when any period works. */
export function templatePeriods(t: Pick<PickerTemplate, "period" | "figures">): Period[] {
  const all = t.figures.length ? t.figures.map((f) => f.period) : [t.period];
  return all.includes(null) ? [] : PERIODS.filter((p) => all.includes(p));
}

/** Why a template cannot fill a Metric with this period, in plain words, or null when it can (or no period is fixed yet). */
export function periodReason(t: Pick<PickerTemplate, "period" | "figures">, period: string | null | undefined): string | null {
  const fits = templatePeriods(t);
  return !period || !fits.length || fits.includes(period as Period) ? null : `Needs a ${fits.map((p) => PERIOD_LABEL[p].toLowerCase()).join(" or ")} Metric.`;
}

/** The field "Ready-made template: None · Choose…", with Change and Remove once chosen. `why` says why one does not fit. */
export function TemplatePicker({ id, value, onChange, templates, why, required }: { required?: boolean; id: string; value: string; onChange: (id: string) => void; templates: PickerTemplate[]; why: (t: PickerTemplate) => string | null }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const chosen = templates.find((t) => t.id === value);
  const wanted = text.trim().toLowerCase();
  const found = templates.filter((t) => t.group === ALWAYS || !wanted || `${t.label} ${t.reads}`.toLowerCase().includes(wanted));
  const fitting = found.filter((t) => !why(t));
  const groups = [
    ...TEMPLATE_GROUPS.filter((g) => g !== ALWAYS).map((g) => ({ name: g, rows: fitting.filter((t) => t.group === g) })),
    { name: "Does not fit", rows: found.filter((t) => why(t)) },
    { name: ALWAYS, rows: fitting.filter((t) => t.group === ALWAYS) },
  ].filter((g) => g.rows.length);
  const nothing = wanted && found.every((t) => t.group === ALWAYS);
  return (
    <div role="group" aria-labelledby={`${id}-label`} className="grid gap-1 text-sm">
      <span id={`${id}-label`} className="font-medium">Ready-made template{required ? "" : " (optional)"}</span>
      <div className="flex flex-wrap items-center gap-2">
        <span id={id} className="min-w-0 break-words">{chosen?.label ?? "None"}</span>
        {/* One button for both words, so focus comes back to it when the panel shuts. */}
        <Button type="button" variant="outline" size="sm" className="max-md:h-11" aria-label={chosen ? "Change the template" : "Choose a template"} onClick={() => { setText(""); setOpen(true); }}>{chosen ? "Change" : "Choose…"}</Button>
        {chosen && <Button type="button" variant="ghost" size="sm" className="max-md:h-11" aria-label="Remove the template" onClick={() => onChange("")}>Remove</Button>}
      </div>
      {open && (
        <Sheet open onOpenChange={setOpen}>
          <SheetContent short className="gap-3 p-4">
            <SheetHeader className="p-0 pr-10">
              <SheetTitle>Ready-made templates</SheetTitle>
              <SheetDescription>Each one fills a Metric from another system.</SheetDescription>
            </SheetHeader>
            <div className="relative">
              <Search aria-hidden className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search templates" aria-label="Search templates" className="pl-9 text-base max-md:h-11 md:text-sm" />
            </div>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
              {nothing && <p className="text-muted-foreground" role="status">No template matches. Any system can send values:</p>}
              {groups.map((g) => (
                <section key={g.name} aria-label={g.name}>
                  <h3 className="mb-1 text-xs font-medium text-muted-foreground">{g.name}</h3>
                  <ul className="flex flex-col gap-1">
                    {g.rows.map((t) => {
                      const not = why(t);
                      return (
                        <li key={t.id}>
                          <Button type="button" variant="ghost" data-template={t.id} disabled={not !== null} aria-pressed={t.id === value} className="h-auto min-h-11 w-full flex-col items-start justify-start gap-0.5 py-2 text-left whitespace-normal aria-pressed:bg-muted" onClick={() => { onChange(t.id); setOpen(false); }}>
                            <span className="font-medium">{t.label}</span>
                            <span className="text-xs font-normal text-muted-foreground">{t.reads}</span>
                            <span className="text-xs font-normal text-muted-foreground">{not ?? `Needs: ${t.needs}`}</span>
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}
