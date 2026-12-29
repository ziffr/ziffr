"use client";
// The selected slide of a deck Ziffr makes, in the slide editor (GLOSSARY: Slide, Slide Type): the drawing large on a
// calm stage and beside it (under it on a narrow screen) one panel with the Show tick, its own headline, its chart and the answers it asks
// for. It only edits what the page holds; the page saves it. The drawing is of what this person may see (rule 3).
import { Maximize2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { SlideView } from "@/decks/slides/slide-view";
import { canBeChart, canBeTable } from "@ziffr/core/deck-drawing/chart-form";
import type { DeckLook, SlideDrawing } from "@ziffr/core/deck-drawing/draw-deck";
import type { PartForm } from "@ziffr/core/deck-drawing/slides/parts-chart";
import type { ChartSlideOptions, SlideChartForm } from "@ziffr/pack/deck-description";

/** What the person has typed or ticked for one slide, before it is saved. */
export type SlideEdit = { hidden: boolean; headline: string; answers: string[]; chart: ChartEdit | null; /** "What is behind it" on a table slide; null on any other. */ notes?: boolean | null };

/** The switch for the notes column a stored slide has; null for a slide without one. */
export const notesChoice = (slide: Omit<EditedSlide, "id">): boolean | null => (slide.type === "table" ? (slide.options as { notes?: boolean }).notes === true : null);

/** Whether a slide is a table and stays one. A table of more Metrics than a chart slide holds has no chart choices at all. */
export const staysTable = (type: string, chart: ChartEdit | null): boolean => type === "table" && (chart === null || chart.form === "table");

/** The chart choices of a slide; a null form or periods means Ziffr picks, "table" shows the Metrics in a table. */
export type ChartEdit = { form: SlideChartForm | "table" | null; target: boolean; periods: number | null };

/** What the editor knows of a stored slide. */
export type EditedSlide = { id: string; type: string; options: object; metrics: number[]; answers: { question: string }[] };

/** The chart choices a stored slide has; null for a slide without them. */
export function chartChoices(slide: Omit<EditedSlide, "id">): ChartEdit | null {
  const { form, target, periods } = slide.options as ChartSlideOptions;
  if (canBeChart(slide)) return { form: "table", target: true, periods: periods ?? null };
  if (slide.type !== "chart" && slide.type !== "summary") return null;
  return { form: form ?? null, target: target !== false, periods: periods ?? null };
}

/** The words of each form of a chart: a new form of the format has to be named here. */
const FORM_WORDS: Record<SlideChartForm, string> = { columns: "Columns", line: "Line", ranked: "Ranked bars", shares: "Part of the whole" };

/** The numbers of periods offered; a stored one that is not among them is offered too. */
const PERIOD_CHOICES = [4, 6, 8, 12, 13, 24, 26, 52];

/** A field with its words above it, as every field of the panel. */
const FIELD = "grid min-w-0 gap-1.5 text-sm";
const SELECT = "w-full [&_select]:h-11 [&_select]:w-full md:[&_select]:h-9";

/** A named group of the panel. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid content-start gap-3">
      <h3 className="text-sm font-medium">{title}</h3>
      {children}
    </section>
  );
}

/** The chart fields in one aligned row: how the chart is drawn, over how many periods and with or without the target.
 * A slide whose chart fills a part or stands among figure cards is always drawn as columns, so it offers no form. */
function ChartFields({ chart, columnsOnly, table, parts, onChange }: { chart: ChartEdit; columnsOnly: boolean; table: boolean; parts: PartForm[]; onChange: (chart: ChartEdit) => void }) {
  // A Breakdown chart is offered only where the Metrics have one that fits; a stored one stays named.
  const forms = (Object.keys(FORM_WORDS) as SlideChartForm[]).filter((form) => form === "columns" || form === "line" || form === chart.form || parts.includes(form));
  // A Breakdown chart is of the newest period only and has no Target line, and a table has none either.
  const breakdown = chart.form === "ranked" || chart.form === "shares";
  const periods = chart.periods === null || PERIOD_CHOICES.includes(chart.periods) ? PERIOD_CHOICES : [...PERIOD_CHOICES, chart.periods].sort((a, b) => a - b);
  return (
    <div className="grid grid-cols-2 items-end gap-x-3 gap-y-2 lg:grid-cols-1 xl:grid-cols-2">
      {!columnsOnly && (
        <label className={breakdown ? `${FIELD} col-span-2 lg:col-span-1 xl:col-span-2` : FIELD}>
          <span className="text-muted-foreground">Type</span>
          <NativeSelect value={chart.form ?? ""} onChange={(e) => onChange({ ...chart, form: (e.target.value || null) as ChartEdit["form"] })} className={SELECT}>
            <NativeSelectOption value="">Automatic</NativeSelectOption>
            {forms.map((form) => <NativeSelectOption key={form} value={form}>{FORM_WORDS[form]}</NativeSelectOption>)}
            {table && <NativeSelectOption value="table">Table</NativeSelectOption>}
          </NativeSelect>
        </label>
      )}
      {!breakdown && <label className={FIELD}>
        <span className="text-muted-foreground">Periods in the chart</span>
        <NativeSelect value={chart.periods ?? ""} onChange={(e) => onChange({ ...chart, periods: e.target.value ? Number(e.target.value) : null })} className={SELECT}>
          <NativeSelectOption value="">Automatic (8)</NativeSelectOption>
          {periods.map((n) => <NativeSelectOption key={n} value={n}>{n}</NativeSelectOption>)}
        </NativeSelect>
      </label>}
      {!breakdown && chart.form !== "table" && (
        <label className="col-span-2 inline-flex min-h-11 items-center gap-2 text-sm md:min-h-9 lg:col-span-1 xl:col-span-2">
          <Checkbox checked={chart.target} onCheckedChange={(on) => onChange({ ...chart, target: on === true })} />
          Show target
        </label>
      )}
    </div>
  );
}

/** The slide drawn large in a dialog: Escape or Close shuts it, and it is the same drawing scaled up. */
function EnlargedSlide({ title, slide, look, onClose }: { title: string; slide: SlideDrawing; look: DeckLook; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent size="lg" showCloseButton={false}>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="sr-only">The slide as it is drawn, larger.</DialogDescription>
        <SlideView slide={slide} look={look} />
        <DialogClose render={<Button variant="outline" className="min-h-11 justify-self-end" />}>Close</DialogClose>
      </DialogContent>
    </Dialog>
  );
}

/** One slide in the editor: the stage with the drawing and `toolbar` under it, and the panel. Beside each other on a
 * wide screen, else the panel under the stage. The cover and About these slides are always shown and have no headline
 * of their own to type. */
export function SlideCard({ number, typeName, slide, edit, drawn, look, toolbar, partForms = [], onChange }: {
  number: number;
  typeName: string;
  slide: EditedSlide;
  edit: SlideEdit;
  drawn: SlideDrawing | null;
  look: DeckLook | null;
  toolbar?: ReactNode;
  partForms?: PartForm[];
  onChange: (change: Partial<SlideEdit>) => void;
}) {
  const [large, setLarge] = useState(false);
  const fixed = slide.type === "about" || slide.type === "cover";
  const { part, side, rest, bridge } = slide.options as ChartSlideOptions;
  const title = `${number}. ${typeName}`;
  const view = drawn && look ? <SlideView slide={drawn} look={look} /> : null;
  return (
    <div className="grid min-h-0 min-w-0 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_17rem] lg:grid-rows-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="flex min-h-0 min-w-0 flex-col gap-3 bg-muted/60 p-3 sm:p-4">
        {/* The drawing takes the largest 16:9 the stage has room for. */}
        <div className="grid min-h-0 flex-1 place-items-center lg:[container-type:size]">
          <div key={slide.id} className={`w-full animate-in fade-in duration-200 motion-reduce:animate-none lg:w-[min(100cqw,177.78cqh)] ${edit.hidden ? "opacity-50" : ""}`}>
            {view
              // A click enlarges; Enlarge does the same by keyboard, so the drawing (which may hold links) is no button.
              ? <div onClick={() => setLarge(true)} className="cursor-zoom-in overflow-hidden rounded-[var(--radius-control)] shadow-lg">{view}</div>
              : <div className="grid aspect-video place-items-center rounded-[var(--radius-control)] border border-dashed border-border bg-card p-4 text-center text-sm text-muted-foreground">{edit.hidden ? "Hidden: not in the presentation" : "Saved to show"}</div>}
          </div>
        </div>
        {toolbar}
        {large && drawn && look && <EnlargedSlide title={title} slide={drawn} look={look} onClose={() => setLarge(false)} />}
      </div>
      <div className="min-h-0 min-w-0 border-t border-border lg:overflow-y-auto lg:border-t-0 lg:border-l">
        <div className="flex flex-wrap items-center gap-x-3 border-b border-border px-4 py-2">
          <h2 className="mr-auto text-base font-semibold">{title}</h2>
          {!fixed && (
            <label className="inline-flex min-h-11 items-center gap-2 text-sm">
              <Checkbox checked={!edit.hidden} onCheckedChange={(on) => onChange({ hidden: !on })} />
              Show
            </label>
          )}
          {view && <Button type="button" variant="ghost" className="min-h-11" onClick={() => setLarge(true)}><Maximize2 aria-hidden /> <span className="lg:max-xl:sr-only">Enlarge</span></Button>}
        </div>
        <div className="grid gap-5 p-4">
          {!fixed && (
            <Group title="Headline">
              <label className={FIELD}>
                <span className="sr-only">Own headline</span>
                <Input value={edit.headline} maxLength={140} placeholder="Ziffr writes one" onChange={(ev) => onChange({ headline: ev.target.value })} className="h-11 text-base md:h-9 md:text-sm" />
                <span className="text-xs text-muted-foreground">Leave it empty and Ziffr writes the headline from the numbers.</span>
              </label>
            </Group>
          )}
          {edit.chart && (
            <Group title="Chart">
              <ChartFields chart={edit.chart} columnsOnly={Boolean(part || side !== undefined || rest !== undefined || bridge)} table={canBeTable(slide) || canBeChart(slide)} parts={partForms} onChange={(chart) => onChange({ chart })} />
            </Group>
          )}
          {staysTable(slide.type, edit.chart) && (
            <label className="inline-flex min-h-11 items-center gap-2 text-sm">
              <Checkbox checked={edit.notes === true} onCheckedChange={(on) => onChange({ notes: on === true })} />
              What is behind it (the newest note of each row)
            </label>
          )}
          {slide.answers.length > 0 && (
            <Group title="Answers">
              {slide.answers.map((a, k) => (
                <label key={k} className={FIELD}>
                  <span className="text-muted-foreground">{a.question}</span>
                  <Textarea value={edit.answers[k] ?? ""} maxLength={400} onChange={(ev) => onChange({ answers: edit.answers.map((t, j) => (j === k ? ev.target.value : t)) })} />
                </label>
              ))}
            </Group>
          )}
          {fixed && !edit.chart && !slide.answers.length && <p className="text-sm text-muted-foreground">Ziffr writes this slide. It is always shown.</p>}
        </div>
      </div>
    </div>
  );
}
