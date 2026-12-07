"use client";
// Saving as a team template (GLOSSARY: Widget Template, Deck Template): a widget, a whole slide as a layout, or a deck. Its metrics
// become slots; notes tied to one period or row can follow a rule instead, or are left out. Drawn in the side panel (spec 0050).
import { useId, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { saveSlideLayout, saveTemplate } from "@/app/template-actions";
import { saveAsDeckTemplate } from "@/app/deck-workflow-template-actions";
import { deckSpecifics, RULES_FOR, slideRowNames, slideSpecifics, specifics, toDeckTemplate, toSlideLayout, toTemplate, type Choices, type Specific } from "@ziffr/core/team-templates";
import type { CanvasData, Period, Slot, SlideShape, Widget } from "@ziffr/core/types";
import { periodLabel } from "@ziffr/core/periods";
import { toDescribedTemplate } from "@ziffr/core/deck-template-from-deck";
import type { DeckDescription } from "@ziffr/pack/deck-description";
import { SlideOverWindow } from "./slide-over-window";

type Submit = { name: string; description: string; labels: string[]; choices: Choices; replaceId: number | null; keepTyped?: boolean };

export function SaveTemplateDialog({ widget, data, onClose }: { widget: Widget; data: CanvasData; onClose: () => void }) {
  const items = useMemo(() => specifics(widget), [widget]);
  return (
    <TemplateSaveDialog
      kind="widget"
      title="Save as template"
      data={data}
      items={items}
      grain={data.metrics.find((m) => m.id === widget.metric_ids[0])?.period ?? "month"}
      defaultName={widget.title ?? widget.settings.kicker ?? ""}
      preview={(choices) => toTemplate(widget, data.metrics, choices)}
      submit={(x) => saveTemplate({ widgetId: widget.id, ...x })}
      onClose={onClose}
    />
  );
}

/** "Save slide as layout…": every widget, text box and arrow on the slide. */
export function SaveSlideDialog({ deckId, shapes, data, note, onClose }: { deckId: number; shapes: SlideShape[]; data: CanvasData; /** What of the slide stays behind. */ note?: string; onClose: () => void }) {
  const items = useMemo(() => slideSpecifics(shapes), [shapes]);
  const rows = useMemo(() => slideRowNames(shapes, data), [shapes, data]);
  return (
    <TemplateSaveDialog
      kind="slide"
      title="Save slide as layout"
      note={note}
      data={data}
      items={items}
      grain="month"
      defaultName=""
      preview={(choices, keep) => toSlideLayout(shapes, data.metrics, choices, [], { rows, keep })}
      submit={(x) => saveSlideLayout({ deckId, shapes, ...x })}
      onClose={onClose}
    />
  );
}

/** "Save as Deck Template…": every slide of the deck, sharing one set of Slots (spec 0030). The Preview reads the
 * slides in the editor; the core saves the deck as stored. */
export function SaveDeckDialog({ deckId, slides, data, existing, note, onClose }: { deckId: number; slides: SlideShape[][]; data: CanvasData; existing: Mine[]; /** What of the deck stays behind. */ note?: string; onClose: () => void }) {
  const items = useMemo(() => deckSpecifics(slides), [slides]);
  const rows = useMemo(() => slideRowNames(slides.flat(), data), [slides, data]);
  return (
    <TemplateSaveDialog
      kind="deck"
      title="Save as Deck Template"
      note={note}
      data={data}
      items={items}
      grain="month"
      defaultName=""
      existing={existing}
      preview={(choices, keep) => toDeckTemplate(slides, data.metrics, choices, [], [], { rows, keep })}
      submit={(x) => saveAsDeckTemplate({ deckId, ...x })}
      onClose={onClose}
    />
  );
}

/** "Save as Deck Template…" on a deck Ziffr makes: its Slide Types, with the Metrics left open as Slots (spec 0069).
 * The Preview reads the slides as the page got them; the core saves the deck as stored. `metrics` are the deck's. */
export function SaveMadeDeckDialog({ deckId, description, metrics, existing, onClose }: { deckId: number; description: DeckDescription; metrics: CanvasData["metrics"]; existing: Mine[]; onClose: () => void }) {
  return (
    <TemplateSaveDialog
      kind="deck"
      title="Save as Deck Template"
      note="Answers are never kept."
      slotsHint="Each Metric becomes a Slot that is filled in when the Deck Template is used. The whole team reads the Slot names."
      keepLabel="Keep my headlines, and the numbers and names typed into the words"
      data={{ metrics }}
      items={[]}
      grain="month"
      defaultName=""
      existing={existing}
      preview={(_, keep) => toDescribedTemplate(description, { names: metrics.map((m) => m.name), keep })}
      submit={(x) => saveAsDeckTemplate({ deckId, ...x })}
      onClose={onClose}
    />
  );
}

/** A template of the viewer's own that saving may replace. */
type Mine = { id: number; name: string; description: string; slots: Slot[] };
const NOUN = { widget: "template", slide: "layout", deck: "Deck Template" } as const;
const WHERE = { widget: "Find it under Templates in the Pool, or in Change view.", slide: "Find it under + Slide in any deck.", deck: "Find it under From a Deck Template on the Decks page." } as const;

type SaveProps = {
  kind: "widget" | "slide" | "deck";
  /** A sentence about what the template leaves out. */
  note?: string;
  /** The viewer's own templates of this kind; left out, the widget templates and layouts the canvas has. */
  existing?: Mine[];
  title: string;
  data: Pick<CanvasData, "metrics"> & Partial<Pick<CanvasData, "templates" | "viewer" | "yearStart">>;
  /** What the Slots are, and what ticking to keep typed words keeps; left out, as for drawn slides and widgets. */
  slotsHint?: string;
  keepLabel?: string;
  items: Specific[];
  grain: Period;
  defaultName: string;
  /** `keepTyped`: numbers and Breakdown rows typed into text boxes stay in the template. `typed` are those found. */
  preview: (choices: Choices, keepTyped: boolean) => { slots: Slot[]; notices: string[]; typed?: string[] };
  submit: (x: Submit) => Promise<unknown>;
  onClose: () => void;
};

/** The window: opens the side panel with the form in it, and tells the screen when the panel is closed. */
function TemplateSaveDialog(props: SaveProps) {
  return (
    <SlideOverWindow title={props.title} description="Everyone on the team can use it with their own metrics. Only you can change it." onClose={props.onClose}>
      <TemplateSaveForm {...props} />
    </SlideOverWindow>
  );
}

function TemplateSaveForm({ kind, data, items, grain, defaultName, existing, note, slotsHint, keepLabel, preview: make, submit, onClose }: SaveProps) {
  const mine: Mine[] = existing ?? (data.templates ?? []).filter((t) => t.owner_id === data.viewer && t.kind === kind);
  const [choices, setChoices] = useState<Choices>(() => Object.fromEntries(items.map((x) => [x.key, RULES_FOR[x.kind][0].rule])));
  const [name, setName] = useState(defaultName);
  const [description, setDescription] = useState("");
  const [replaceId, setReplaceId] = useState<number | null>(null);
  // Left out unless the person says to keep them.
  const [keepTyped, setKeepTyped] = useState(false);
  const preview = useMemo(() => make(choices, keepTyped), [make, choices, keepTyped]);
  const [labels, setLabels] = useState<string[]>(() => preview.slots.map((s) => s.label));
  const [pending, start] = useTransition();
  const noun = NOUN[kind];
  const Noun = `${noun[0].toUpperCase()}${noun.slice(1)}`;
  const id = useId();

  return (
        <form
          className="space-y-4 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              try {
                unwrap(await submit({ name, description, labels, choices, replaceId, keepTyped }));
                toast.success(replaceId ? `${Noun} replaced` : `${Noun} saved`, { description: WHERE[kind] });
                onClose();
              } catch (err) {
                toast.error(`${Noun} not saved`, { description: shown(err) });
              }
            });
          }}
        >
          {note && <Alert role="note" className="text-xs">{note}</Alert>}
          {mine.length > 0 && (
            <Field>
              <FieldLabel htmlFor={`${id}-as`}>Save as</FieldLabel>
              <NativeSelect id={`${id}-as`} className="w-full" value={replaceId ?? ""} onChange={(e) => { const id = e.target.value ? Number(e.target.value) : null; setReplaceId(id); const t = mine.find((x) => x.id === id); if (t) { setName(t.name); setDescription(t.description); if (t.slots.length === preview.slots.length) setLabels(t.slots.map((x) => x.label)); } }}>
                <option value="">A new {noun}</option>
                {mine.map((t) => <option key={t.id} value={t.id}>Replace “{t.name}” (keeps its versions)</option>)}
              </NativeSelect>
            </Field>
          )}
          <Field>
            <FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
            <Input id={`${id}-name`} value={name} onChange={(e) => setName(e.target.value)} required placeholder={kind === "slide" ? "e.g. Monthly KPI slide" : kind === "deck" ? "e.g. Quarterly board meeting" : "e.g. Year-on-year Finding"} />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${id}-for`}>What it is for</FieldLabel>
            <Input id={`${id}-for`} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="One line, shown when someone uses it" />
          </Field>

          <FieldSet className="min-w-0 gap-2">
            <FieldLegend variant="label" className="mb-1">Slots</FieldLegend>
            <FieldDescription className="text-xs nth-last-2:mt-0">{slotsHint ?? `Each metric becomes a slot that is filled in when the ${noun} is used. Its name in the text becomes {metric}.`}</FieldDescription>
            {preview.slots.length === 0 && <p className="text-xs text-muted-foreground">No metrics on it: it is used as it is.</p>}
            <ul className="space-y-1.5">
              {preview.slots.map((s, i) => (
                <li key={i} className="flex flex-wrap items-center gap-2">
                  <Input aria-label={`Slot ${i + 1} name`} value={labels[i] ?? ""} onChange={(e) => setLabels(labels.map((l, j) => (j === i ? e.target.value : l)))} />
                  <span className="text-xs text-muted-foreground">{s.multiple ? "one or more" : "one metric"}, now {(s.exampleIds ?? []).map((id) => data.metrics.find((m) => m.id === id)?.name).filter(Boolean).join(", ")}</span>
                </li>
              ))}
            </ul>
          </FieldSet>

          {items.length > 0 && (
            <FieldSet className="min-w-0 gap-2">
              <FieldLegend variant="label" className="mb-1">Notes tied to one period or row</FieldLegend>
              <FieldDescription className="text-xs nth-last-2:mt-0">Another metric will not have the same period or row. Let each note follow a rule, or leave it out.</FieldDescription>
              <ul className="space-y-1.5">
                {items.map((x) => (
                  <li key={x.key} className="grid gap-1">
                    <span className="truncate" title={x.text}>“{x.text}” <span className="text-xs text-muted-foreground">at {x.kind === "period" ? periodLabel(x.at, grain, data.yearStart!, true) : x.at}</span></span>
                    <NativeSelect className="w-full" aria-label={`Rule for ${x.text}`} value={choices[x.key]} onChange={(e) => setChoices({ ...choices, [x.key]: e.target.value as Choices[string] })}>
                      {RULES_FOR[x.kind].map((r) => <option key={r.rule} value={r.rule}>{r.label}</option>)}
                      <option value="drop">Leave out</option>
                    </NativeSelect>
                  </li>
                ))}
              </ul>
            </FieldSet>
          )}

          {preview.notices.length > 0 && (
            <ul className="space-y-0.5 rounded-[var(--radius-control)] bg-muted p-2.5 text-xs text-muted-foreground">
              {preview.notices.map((n, i) => <li key={i}>{n}</li>)}
            </ul>
          )}
          {Boolean(preview.typed?.length) && (
            <label className="flex items-start gap-2 text-sm max-md:min-h-11">
              <Checkbox checked={keepTyped} onCheckedChange={(on) => setKeepTyped(on === true)} className="mt-0.5" />
              {keepLabel ?? "Keep the numbers and row names typed into text boxes"}
            </label>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={pending || !name.trim()}>{replaceId ? `Replace ${noun}` : `Save ${noun}`}</Button>
          </div>
        </form>
  );
}
