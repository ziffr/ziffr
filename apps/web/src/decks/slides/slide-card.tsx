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
import { Textarea } from "@/components/ui/textarea";
import { SlideView } from "@/decks/slides/slide-view";
import type { DeckLook, SlideDrawing } from "@ziffr/core/deck-drawing/draw-deck";

/** What the person has typed or ticked for one slide, before it is saved. */
export type SlideEdit = { hidden: boolean; headline: string; answers: string[] };

/** The slide drawn large in a dialog: Escape or Close shuts it, and the preview is the same drawing scaled up. */
export function EnlargedSlide({ title, slide, look, onClose }: { title: string; slide: SlideDrawing; look: DeckLook; onClose: () => void }) {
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
  slide: { id: string; type: string; answers: { question: string }[] };
  edit: SlideEdit;
  drawn: SlideDrawing | null;
  look: DeckLook | null;
  onChange: (change: Partial<SlideEdit>) => void;
}) {
  const [large, setLarge] = useState(false);
  const fixed = slide.type === "about" || slide.type === "cover";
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
