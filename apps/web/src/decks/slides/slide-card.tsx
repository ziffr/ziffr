"use client";
// One slide of a deck Ziffr makes, as a compact card on the deck page (GLOSSARY: Slide, Slide Type): a small preview with
// Enlarge, the slide's number and type, the Show tick, its own headline and the answers it asks for. The card only edits
// what the page holds; the page saves it. The preview draws what this person may see, as everywhere (rule 3).
import { Maximize2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { SlideView } from "@/decks/slides/slide-view";
import type { DeckLook, SlideDrawing } from "@ziffr/core/deck-drawing/draw-deck";
import type { ChartSlideOptions, SlideChartForm } from "@ziffr/pack/deck-description";

/** What the person has typed or ticked for one slide, before it is saved. */
export type SlideEdit = { hidden: boolean; headline: string; answers: string[]; chart: ChartEdit | null };

/** The chart choices of a chart or summary slide; a null form or periods means Ziffr picks. */
export type ChartEdit = { form: SlideChartForm | null; target: boolean; periods: number | null };

/** The chart choices a stored slide has; null for a slide type without them. */
export function chartChoices(slide: { type: string; options: object }): ChartEdit | null {
  if (slide.type !== "chart" && slide.type !== "summary") return null;
  const { form, target, periods } = slide.options as ChartSlideOptions;
  return { form: form ?? null, target: target !== false, periods: periods ?? null };
}

/** The words of each form of a chart: a new form of the format has to be named here. */
const FORM_WORDS: Record<SlideChartForm, string> = { columns: "Columns", line: "Line" };

/** The numbers of periods offered; a stored one that is not among them is offered too. */
const PERIOD_CHOICES = [4, 6, 8, 12, 13, 24, 26, 52];

/** The Chart field: how the chart is drawn, over how many periods and with or without the target. A slide whose chart
 * fills a part or stands among figure cards is always drawn as columns, so it offers no form. */
function ChartFields({ chart, columnsOnly, onChange }: { chart: ChartEdit; columnsOnly: boolean; onChange: (chart: ChartEdit) => void }) {
  const periods = chart.periods === null || PERIOD_CHOICES.includes(chart.periods) ? PERIOD_CHOICES : [...PERIOD_CHOICES, chart.periods].sort((a, b) => a - b);
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
      {!columnsOnly && (
        <label className="grid gap-1 text-sm">
          <span className="text-muted-foreground">Chart</span>
          <NativeSelect value={chart.form ?? ""} onChange={(e) => onChange({ ...chart, form: (e.target.value || null) as SlideChartForm | null })} className="[&_select]:h-11 md:[&_select]:h-9">
            <NativeSelectOption value="">Automatic</NativeSelectOption>
            {Object.entries(FORM_WORDS).map(([form, words]) => <NativeSelectOption key={form} value={form}>{words}</NativeSelectOption>)}
          </NativeSelect>
        </label>
      )}
      <label className="grid gap-1 text-sm">
        <span className="text-muted-foreground">Periods in the chart</span>
        <NativeSelect value={chart.periods ?? ""} onChange={(e) => onChange({ ...chart, periods: e.target.value ? Number(e.target.value) : null })} className="[&_select]:h-11 md:[&_select]:h-9">
          <NativeSelectOption value="">Automatic (8)</NativeSelectOption>
          {periods.map((n) => <NativeSelectOption key={n} value={n}>{n}</NativeSelectOption>)}
        </NativeSelect>
      </label>
      <label className="inline-flex min-h-11 items-center gap-2 text-sm">
        <Checkbox checked={chart.target} onCheckedChange={(on) => onChange({ ...chart, target: on === true })} />
        Show target
      </label>
    </div>
  );
}

/** The slide drawn large in a dialog: Escape or Close shuts it, and the preview is the same drawing scaled up. */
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

/** One slide: preview and Enlarge on the left (40% of the width from a tablet up), the fields to its right. The cover and
 * About these slides are always shown and have no headline of their own to type. */
export function SlideCard({ number, typeName, slide, edit, drawn, look, onChange }: {
  number: number;
  typeName: string;
  slide: { id: string; type: string; options: object; answers: { question: string }[] };
  edit: SlideEdit;
  drawn: SlideDrawing | null;
  look: DeckLook | null;
  onChange: (change: Partial<SlideEdit>) => void;
}) {
  const [large, setLarge] = useState(false);
  const fixed = slide.type === "about" || slide.type === "cover";
  const { part, side, rest, bridge } = slide.options as ChartSlideOptions;
  return (
    <li className="grid gap-3 rounded-[var(--radius-card)] border border-border p-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4 sm:p-4">
      <div className="grid content-start gap-2">
        <div className={edit.hidden ? "opacity-50" : undefined}>
          {drawn && look ? <SlideView slide={drawn} look={look} /> : <div className="grid aspect-video place-items-center rounded-[var(--radius-control)] bg-muted p-2 text-center text-xs text-muted-foreground">{edit.hidden ? "Hidden: not in the presentation" : "Saved to show"}</div>}
        </div>
        {drawn && look && <Button type="button" variant="outline" className="min-h-11 justify-self-start" onClick={() => setLarge(true)}><Maximize2 aria-hidden /> Enlarge</Button>}
        {large && drawn && look && <EnlargedSlide title={`${number}. ${typeName}`} slide={drawn} look={look} onClose={() => setLarge(false)} />}
      </div>
      <div className="grid min-w-0 content-start gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base">{number}. {typeName}</h2>
          {!fixed && (
            <label className="inline-flex min-h-11 items-center gap-2 text-sm">
              <Checkbox checked={!edit.hidden} onCheckedChange={(on) => onChange({ hidden: !on })} />
              Show
            </label>
          )}
        </div>
        {!fixed && (
          <label className="text-sm">
            <span className="text-muted-foreground">Own headline</span>
            <Input value={edit.headline} maxLength={140} placeholder="Ziffr writes one" onChange={(ev) => onChange({ headline: ev.target.value })} className="mt-1 h-11 text-base md:h-9" />
            <span className="mt-1 block text-xs text-muted-foreground">Leave it empty and Ziffr writes the headline from the numbers.</span>
          </label>
        )}
        {edit.chart && <ChartFields chart={edit.chart} columnsOnly={Boolean(part || side !== undefined || rest !== undefined || bridge)} onChange={(chart) => onChange({ chart })} />}
        {slide.answers.map((a, k) => (
          <label key={k} className="text-sm">
            <span className="text-muted-foreground">{a.question}</span>
            <Textarea value={edit.answers[k] ?? ""} maxLength={400} onChange={(ev) => onChange({ answers: edit.answers.map((t, j) => (j === k ? ev.target.value : t)) })} className="mt-1" />
          </label>
        ))}
      </div>
    </li>
  );
}
