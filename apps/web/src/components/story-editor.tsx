"use client";
// Edits a Finding's words and emphasis (GLOSSARY: Finding). Shared by dashboards, stories and decks.
import { useId, useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { storyBreakdown, storyDefaults } from "@/views/story";
import { PanelEditor } from "@/components/panel-editor";
import { PlaceholderHints } from "@/components/placeholder-hints";
import { RULES_FOR } from "@ziffr/core/team-templates";
import type { AnchorRule, CanvasData, Callout, Metric, Widget, WidgetSettings } from "@ziffr/core/types";
import { periodLabel } from "@ziffr/core/periods";

type W = Pick<Widget, "template" | "metric_ids" | "settings">;

export function StoryEditor({ widget, data, m, onSave, saveLabel = "Apply" }: { widget: W; data: CanvasData; m: Metric; onSave: (settings: WidgetSettings) => void; saveLabel?: string }) {
  const [s, setS] = useState<WidgetSettings>(widget.settings);
  const d = storyDefaults({ ...widget, settings: s }, data, m);
  const b = storyBreakdown({ ...widget, settings: s }, data, m);
  const set = <K extends keyof WidgetSettings>(k: K, v: WidgetSettings[K]) => setS((x) => ({ ...x, [k]: v }));
  const series = data.series[m.slug] ?? [];
  const callouts = s.callouts ?? [];
  const isLine = widget.template === "story-line";
  const composed = widget.template === "story";

  return (
    <form
      className="space-y-3 p-3 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(s);
      }}
    >
      <div className="font-semibold">Finding</div>
      {composed && (
        <Labelled label="Kicker" hint="A short line above the headline, such as the topic and the period.">
          {(field) => <Input {...field} value={s.kicker ?? ""} onChange={(e) => set("kicker", e.target.value)} />}
        </Labelled>
      )}
      <Labelled label="Headline" hint="State the finding. Leave empty to use the suggestion. Words in braces fill themselves in, see below.">
        {(field) => <Textarea {...field} rows={2} value={s.headline ?? ""} placeholder={d.headline} onChange={(e) => set("headline", e.target.value)} />}
      </Labelled>
      <Labelled label="Subline">
        {(field) => <Input {...field} value={s.subline ?? ""} placeholder={d.subline} onChange={(e) => set("subline", e.target.value)} />}
      </Labelled>

      {composed && (
        <Group label="Panels">
          <PanelEditor panels={s.panels ?? []} data={data} onChange={(p) => set("panels", p)} />
        </Group>
      )}

      {!isLine && !composed && b.periods.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          <Labelled label="Breakdown of">
            {(field) => (
              <NativeSelect {...field} value={s.period ?? ""} onChange={(e) => set("period", e.target.value || null)} className="w-full">
                <NativeSelectOption value="">Latest ({periodLabel(b.periods[b.periods.length - 1], m.period, data.yearStart, true)})</NativeSelectOption>
                {[...b.periods].reverse().map((p) => <NativeSelectOption key={p} value={p}>{periodLabel(p, m.period, data.yearStart, true)}</NativeSelectOption>)}
              </NativeSelect>
            )}
          </Labelled>
          <Labelled label="Highlight">
            {(field) => (
              <NativeSelect {...field} value={s.highlight ?? ""} onChange={(e) => set("highlight", e.target.value || null)} className="w-full">
                <NativeSelectOption value="">Largest ({b.rows[0]?.label ?? "none"})</NativeSelectOption>
                {b.rows.map((r) => <NativeSelectOption key={r.label} value={r.label}>{r.label}</NativeSelectOption>)}
              </NativeSelect>
            )}
          </Labelled>
        </div>
      )}

      {isLine && (
        <Group label="Callouts" hint="A short note at a moment that matters.">
          <ul className="space-y-1.5">
            {callouts.map((c, i) => (
              <li key={i} className="flex gap-1.5">
                <NativeSelect
                  aria-label="Where"
                  value={c.rule ? `rule:${c.rule}` : c.period}
                  onChange={(e) => {
                    const v = e.target.value;
                    set("callouts", callouts.map((x, j) => (j !== i ? x : v.startsWith("rule:") ? { ...x, period: "", rule: v.slice(5) as AnchorRule } : { text: x.text, period: v })));
                  }}
                  className="w-28 shrink-0"
                >
                  <NativeSelectOptGroup label="Follows the data">
                    {RULES_FOR.period.map((r) => <NativeSelectOption key={r.rule} value={`rule:${r.rule}`}>{r.label}</NativeSelectOption>)}
                  </NativeSelectOptGroup>
                  <NativeSelectOptGroup label="One period">
                    {[...series].reverse().slice(0, s.window ?? 12).map((p) => <NativeSelectOption key={p.period} value={p.period}>{periodLabel(p.period, m.period, data.yearStart, true)}</NativeSelectOption>)}
                  </NativeSelectOptGroup>
                </NativeSelect>
                <Input aria-label="Callout text" value={c.text} onChange={(e) => set("callouts", callouts.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
                <Button type="button" variant="ghost" size="icon" aria-label="Remove callout" onClick={() => set("callouts", callouts.filter((_, j) => j !== i))} className="text-muted-foreground"><X aria-hidden /></Button>
              </li>
            ))}
          </ul>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => set("callouts", [...callouts, { period: series[series.length - 1]?.period ?? "", text: "" } as Callout])}
            className="self-start text-muted-foreground"
          >
            <Plus aria-hidden /> Add callout
          </Button>
        </Group>
      )}

      {composed && (
        <Labelled label="Footnotes">
          {(field) => <Textarea {...field} rows={2} value={s.footnote ?? ""} onChange={(e) => set("footnote", e.target.value)} />}
        </Labelled>
      )}
      <Labelled label="Source line">
        {(field) => <Input {...field} value={s.source ?? ""} placeholder={d.source} onChange={(e) => set("source", e.target.value)} />}
      </Labelled>
      <PlaceholderHints about="the Finding" />
      <Button type="submit" className="w-full">{saveLabel}</Button>
    </form>
  );
}

/** One control with its label and help. The label points at the control, so a click on blank space does nothing. */
function Labelled({ label, hint, children }: { label: string; hint?: string; children: (field: { id: string; "aria-describedby"?: string }) => React.ReactNode }) {
  const id = useId();
  return (
    <Field className="gap-1">
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children({ id, "aria-describedby": hint ? `${id}-hint` : undefined })}
      {hint && <FieldDescription id={`${id}-hint`} className="text-xs">{hint}</FieldDescription>}
    </Field>
  );
}

/** Several controls under one name: a fieldset, never a label around them. */
function Group({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <FieldSet className="min-w-0 gap-1.5">
      <FieldLegend variant="label">{label}</FieldLegend>
      {children}
      {hint && <FieldDescription className="text-xs">{hint}</FieldDescription>}
    </FieldSet>
  );
}
