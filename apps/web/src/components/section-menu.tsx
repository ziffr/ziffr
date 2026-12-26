"use client";
// The ⋯ menu of a Section while its Dashboard is edited (GLOSSARY: Section): its heading and line, moving it with its cards without a mouse, and removing the bar. The core checks who may
// change it and everything that is sent; the limits here only help.
import { useId, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, EllipsisVertical, PencilLine, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { NOTE_HEADING_MAX } from "@ziffr/core/note-widget";
import { cardsOfSection, SECTION_PICK_MAX, sectionLineOf, sectionPicks, type SectionLineKind } from "@ziffr/core/section-rules";
import type { CanvasData, Widget } from "@ziffr/core/types";
import { widgetMetricIds } from "@ziffr/core/widget-metrics";
import { removeWidget, updateWidget } from "@/app/canvas-actions";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { sectionName } from "./section-bar";

const LINES: { value: SectionLineKind; label: string; hint: string }[] = [
  { value: "problems", label: "Problems", hint: "How many are off target and what is late, or that all is on target" },
  { value: "metrics", label: "One or two numbers", hint: "Their latest value and how it moved" },
  { value: "words", label: "My own words", hint: "A fixed text" },
  { value: "none", label: "Nothing", hint: "Only the heading" },
];

type Props = {
  section: Widget;
  widgets: readonly Widget[];
  data: CanvasData;
  canUp: boolean;
  canDown: boolean;
  onMove: (by: -1 | 1) => void;
};

/** The menu at the end of a Section's bar, and the window it opens. */
export function SectionMenu({ section, widgets, data, canUp, canDown, onMove }: Props) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const name = sectionName(section);
  const act = (f: () => Promise<unknown>, title: string, then?: () => void) => start(async () => {
    try { unwrap(await f()); then?.(); } catch (e) { toast.error(title, { description: shown(e) }); }
  });
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`Options for ${name}`} onMouseDown={(e) => e.stopPropagation()}
          className="relative ml-auto flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-control)] text-muted-foreground outline-none after:absolute after:-inset-1.5 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
          <EllipsisVertical aria-hidden className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {/* The menu closes first: a window opened by it would lose its focus to the closing menu. */}
          <DropdownMenuItem className="min-h-11" onClick={() => setTimeout(() => setEditing(true), 0)}><PencilLine /> Edit section…</DropdownMenuItem>
          <DropdownMenuItem className="min-h-11" disabled={!canUp} onClick={() => onMove(-1)}><ArrowUp /> Move up</DropdownMenuItem>
          <DropdownMenuItem className="min-h-11" disabled={!canDown} onClick={() => onMove(1)}><ArrowDown /> Move down</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="min-h-11 text-destructive" onClick={() => act(() => removeWidget(section.id), "Not removed")}><Trash2 /> Remove the bar, keep its cards</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {editing && (
        <SectionForm section={section} widgets={widgets} data={data} pending={pending} onClose={() => setEditing(false)}
          onSave={(patch) => act(() => updateWidget(section.id, patch), "Not saved", () => setEditing(false))} />
      )}
    </>
  );
}

function SectionForm({ section, widgets, data, pending, onSave, onClose }: Pick<Props, "section" | "widgets" | "data"> & { pending: boolean; onSave: (patch: Parameters<typeof updateWidget>[1]) => void; onClose: () => void }) {
  const id = useId();
  const [heading, setHeading] = useState(section.title ?? "");
  const [line, setLine] = useState<SectionLineKind>(sectionLineOf(section.settings));
  const [words, setWords] = useState(section.settings.sectionWords ?? "");
  const [folded, setFolded] = useState(section.settings.sectionFolded === true);
  // The Metrics on this Section's own cards, by the names this person sees; one offered by another Workspace too.
  const choices = [...new Set(cardsOfSection(widgets, section.id).flatMap((w) => widgetMetricIds(w.metric_ids, w.settings)))].flatMap((m) => {
    const tile = data.offered?.[m];
    const name = data.metrics.find((x) => x.id === m)?.name ?? (tile?.state === "available" ? tile.metric.name : undefined);
    return name ? [{ id: m, name }] : [];
  });
  const [picks, setPicks] = useState<number[]>(() => sectionPicks(section.settings).filter((p) => choices.some((c) => c.id === p)));
  const save = () => onSave({ title: heading.trim() || null, settings: { sectionLine: line, sectionWords: words, sectionMetrics: picks, sectionFolded: folded } });
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <DialogHeader>
            <DialogTitle>Edit section</DialogTitle>
            <DialogDescription>Every card below it, down to the next section, belongs to it.</DialogDescription>
          </DialogHeader>
          <label className="block space-y-1 text-sm"><span className="font-medium">Heading</span>
            <Input autoFocus value={heading} onChange={(e) => setHeading(e.target.value)} maxLength={NOTE_HEADING_MAX} placeholder="Sales, for example" className="max-md:h-11" />
          </label>
          <fieldset className="space-y-1">
            <legend id={`${id}-line`} className="text-sm font-medium">Beside the heading</legend>
            <RadioGroup aria-labelledby={`${id}-line`} value={line} onValueChange={(v) => setLine(v as SectionLineKind)} className="gap-0">
              {LINES.map((l) => (
                <label key={l.value} className="flex min-h-11 cursor-pointer items-center gap-3 py-1 text-sm">
                  <RadioGroupItem value={l.value} />
                  <span>{l.label}<span className="block text-xs text-muted-foreground">{l.hint}</span></span>
                </label>
              ))}
            </RadioGroup>
          </fieldset>
          {line === "metrics" && (
            <fieldset className="max-h-56 space-y-0 overflow-y-auto rounded-[var(--radius-control)] border border-border px-3 py-1">
              <legend className="px-1 text-sm font-medium">Choose one or two</legend>
              {choices.length === 0 && <p className="py-2 text-sm text-muted-foreground">This section has no card with a number yet.</p>}
              {choices.map((c) => {
                const on = picks.includes(c.id);
                return (
                  <label key={c.id} className="flex min-h-11 items-center gap-3 text-sm">
                    <Checkbox checked={on} disabled={!on && picks.length >= SECTION_PICK_MAX} onCheckedChange={(v) => setPicks((p) => (v === true ? [...p, c.id].slice(0, SECTION_PICK_MAX) : p.filter((x) => x !== c.id)))} />
                    <span className="min-w-0 break-words">{c.name}</span>
                  </label>
                );
              })}
            </fieldset>
          )}
          {line === "words" && (
            <label className="block space-y-1 text-sm"><span className="font-medium">Your words</span>
              <Input value={words} onChange={(e) => setWords(e.target.value)} maxLength={NOTE_HEADING_MAX} className="max-md:h-11" />
            </label>
          )}
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <Checkbox checked={folded} onCheckedChange={(v) => setFolded(v === true)} />
            <span>Starts folded<span className="block text-xs text-muted-foreground">Everyone can open it. Print and Present always show its cards.</span></span>
          </label>
          <DialogFooter>
            <Button type="button" variant="outline" className="max-md:h-11" onClick={onClose}>Cancel</Button>
            <Button type="submit" className="max-md:h-11" disabled={pending}>Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
