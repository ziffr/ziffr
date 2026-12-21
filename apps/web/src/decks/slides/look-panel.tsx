"use client";
// The look of a deck Ziffr makes (GLOSSARY: Deck Design, Theme, Font Set), in one panel on the deck page: Design, Emphasis,
// App Content (what the screens call a Theme), Fonts and the deck's own footer. It opens and closes; closed, its line
// names what is set. Each field has one line of help. It saves nothing itself: the page does.
import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import type { DeckDescription } from "@ziffr/pack/deck-description";

/** The Deck Designs as the person reads them. */
export const DESIGN_WORDS: Record<DeckDescription["design"], string> = {
  band: "Band", column: "Column left", "column-right": "Column right", "takeaway-bar": "Takeaway bar", editorial: "Editorial", open: "Open", "big-number": "Big number", compact: "Compact", kicker: "Accent bar",
};

/** A label, its control and one line of help. */
function Row({ label, help, children }: { label: string; help: string; children: ReactNode }) {
  return (
    <div className="min-w-0 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <div className="mt-1">{children}</div>
      <p className="mt-1 text-xs text-muted-foreground">{help}</p>
    </div>
  );
}

/** The panel. `theme` and `fonts` are the two pickers, drawn by the page; `summary` is what the closed line says after "Look". */
export function LookPanel({ design, emphasis, footer, pending, summary, theme, fonts, onDesign, onEmphasis, onFooter }: {
  design: DeckDescription["design"]; emphasis: DeckDescription["emphasis"]; footer: string; pending: boolean; summary: string; theme: ReactNode; fonts: ReactNode;
  onDesign: (d: DeckDescription["design"]) => void; onEmphasis: (e: DeckDescription["emphasis"]) => void; onFooter: (f: string) => void;
}) {
  return (
    <Collapsible className="mb-6 rounded-[var(--radius-card)] border border-border">
      <CollapsibleTrigger className="group/look flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm sm:px-4">
        <span className="min-w-0"><span className="font-medium">Look</span><span className="text-muted-foreground"> · {summary}</span></span>
        <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-aria-expanded/look:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="grid gap-4 border-t border-border p-3 sm:grid-cols-2 sm:p-4">
          <label className="block min-w-0 text-sm">
            <span className="text-muted-foreground">Design</span>
            <NativeSelect value={design} disabled={pending} onChange={(e) => onDesign(e.target.value as typeof design)} className="mt-1 w-full">
              {Object.entries(DESIGN_WORDS).map(([value, words]) => <option key={value} value={value}>{words}</option>)}
            </NativeSelect>
            <span className="mt-1 block text-xs text-muted-foreground">Where headlines and the so-what stand on every slide.</span>
          </label>
          <label className="block min-w-0 text-sm">
            <span className="text-muted-foreground">Emphasis</span>
            <NativeSelect value={emphasis} disabled={pending} onChange={(e) => onEmphasis(e.target.value as typeof emphasis)} className="mt-1 w-full">
              <option value="strong">Strong</option>
              <option value="quiet">Quiet</option>
            </NativeSelect>
            <span className="mt-1 block text-xs text-muted-foreground">How loud the coloured area of the design is.</span>
          </label>
          <Row label="App Content" help="The colours, logo and footer of every slide. Owners and Admins change them.">{theme}</Row>
          <Row label="Fonts" help="PowerPoint and Keynote files switch only between serif and sans.">{fonts}</Row>
          <label className="block min-w-0 text-sm sm:col-span-2">
            <span className="text-muted-foreground">Footer</span>
            <Input value={footer} maxLength={120} placeholder="The App Content's footer" onChange={(e) => onFooter(e.target.value)} className="mt-1 h-11 text-base md:h-9" />
            <span className="mt-1 block text-xs text-muted-foreground">Replaces the footer of the App Content on every slide of this deck.</span>
          </label>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
