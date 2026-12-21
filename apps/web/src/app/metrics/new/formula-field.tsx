"use client";
// The Formula field of a Derived Metric (GLOSSARY: Derived Metric; ticket #2840): a text area that grows with the
// formula, and the picks that put Metrics and change( ), prev( ) and target( ) into it at the cursor. Enlarged, the area
// and the function buttons stay on screen: beside the Metrics on a wide screen, pinned above them on a phone.
import { useLayoutEffect, useRef, useState } from "react";
import type { FormulaChoice } from "@ziffr/core/derived-metrics";
import { formulaInputs, readFormula } from "@ziffr/core/formula";
import { PERIOD_LABEL } from "@ziffr/core/periods";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ListTree } from "lucide-react";
import { MetricsSidePanel } from "@/components/metrics-side-panel";
import { cn } from "@/lib/utils";

const PICK = "rounded-full max-md:min-h-11 pointer-coarse:min-h-11";
type Wrap = "change" | "prev" | "target";
// The buttons for the signs: what stands on the button, what goes into the formula (the characters the core reads).
const SIGNS = [["+", "+", "Plus"], ["\u2212", "-", "Minus"], ["\u00d7", "*", "Times"], ["\u00f7", "/", "Divided by"], ["(", "(", "Open bracket"], [")", ")", "Close bracket"]] as const;

/** What the live line says about a formula: null while it is empty, else the core's own reader's answer, or a Metric that is not on the list. Runs in the browser; the core reads the formula again on save. */
export function formulaLine(formula: string, choices: readonly Pick<FormulaChoice, "slug" | "name">[]): { ok: boolean; text: string } | null {
  if (!formula.trim()) return null;
  const read = readFormula(formula);
  if (!read.ok) return { ok: false, text: read.reason };
  const known = new Set(choices.map((c) => c.slug));
  const unknown = formulaInputs(formula).find((s) => !known.has(s));
  if (unknown) return { ok: false, text: `{${unknown}} is not one of the Metrics you can calculate from.` };
  return { ok: true, text: "The formula can be read." };
}

/** The field with its picks. `value` is the formula; only the names of the Metrics the core listed are offered. */
export function FormulaField({ choices, value, onChange, describedBy }: { choices: FormulaChoice[]; value: string; onChange: (formula: string) => void; describedBy: string }) {
  const box = useRef<HTMLTextAreaElement>(null);
  // A function chosen: the next Metric picked goes inside it, as change({slug}).
  const [wrap, setWrap] = useState<Wrap | null>(null);
  const [large, setLarge] = useState(false);
  // The list of Metrics beside the form; on a phone it covers half the screen, so it closes after each pick.
  const [listing, setListing] = useState(false);
  // Grows with the text where the browser cannot size a field to its content by itself.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || window.CSS?.supports?.("field-sizing", "content")) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value, large]);
  // Typed in where the cursor stands, the way the person would, so that Undo takes it out again.
  const insert = (text: string) => {
    const el = box.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    if (!document.execCommand?.("insertText", false, text)) {
      el.setRangeText(text, el.selectionStart, el.selectionEnd, "end");
      onChange(el.value);
    }
  };
  const pick = (slug: string) => {
    insert(wrap ? `${wrap}({${slug}})` : `{${slug}}`);
    setWrap(null);
    if (window.matchMedia?.("(max-width: 639px)").matches) setListing(false);
  };
  const line = formulaLine(value, choices);
  // A press on a pick leaves the cursor, and a phone's keyboard, where they are.
  const keepCursor = (e: React.MouseEvent) => e.preventDefault();
  return (
    <div data-enlarged={large || undefined} className={cn(large && "lg:grid lg:grid-cols-2 lg:gap-x-5")}>
      <div className={cn(large && "sticky top-0 z-10 bg-card py-2 lg:top-4 lg:self-start")}>
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <Label htmlFor="derived-formula">Formula</Label>
          <div className="flex items-center gap-1">
            <Button type="button" variant="outline" size="sm" className="max-md:min-h-11 pointer-coarse:min-h-11" aria-pressed={listing} onClick={() => setListing(!listing)}>
              <ListTree aria-hidden /> Metrics
            </Button>
            <Button type="button" variant="ghost" size="sm" className="max-md:min-h-11 pointer-coarse:min-h-11" aria-controls="derived-formula" aria-expanded={large} onClick={() => setLarge(!large)}>
              {large ? "Make smaller" : "Enlarge"}
            </Button>
          </div>
        </div>
        <Textarea
          id="derived-formula" name="formula" required maxLength={500} rows={2} ref={box} value={value} onChange={(e) => onChange(e.target.value)}
          placeholder="e.g. {revenue} - {cost}" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false}
          className={cn("resize-y font-mono md:text-base", large && "max-h-[35dvh] min-h-28 lg:max-h-[70dvh] lg:min-h-64")}
          aria-describedby={describedBy}
        />
        {line && (
          <p data-testid="formula-line" role="status" className={cn("mt-1.5 text-sm", line.ok ? "text-good" : "text-destructive")}>{line.text}</p>
        )}
        <div role="group" aria-label="Signs and brackets" className="mt-2 flex flex-wrap gap-1.5">
          {SIGNS.map(([shown, typed, name]) => (
            <Button key={typed} type="button" variant="outline" size="sm" aria-label={name} onMouseDown={keepCursor} onClick={() => insert(typed)} className={cn(PICK, "min-w-11 font-mono text-base")}>
              {shown}
            </Button>
          ))}
        </div>
        <div role="group" aria-label="Functions" className="mt-2 flex flex-wrap gap-1.5">
          {(["change", "prev", "target"] as const).map((fn) => (
            <Button key={fn} type="button" variant="outline" size="sm" aria-pressed={wrap === fn} onMouseDown={keepCursor} onClick={() => setWrap(wrap === fn ? null : fn)} className={cn(PICK, "aria-pressed:border-primary aria-pressed:bg-primary/10")}>
              {fn}( )
            </Button>
          ))}
        </div>
      </div>
      <div className={cn("mt-3 space-y-3", large && "lg:mt-0 lg:py-2")}>
        <MetricsSidePanel open={listing} onOpenChange={setListing} hint={wrap ? `Pick a Metric to put inside ${wrap}( ).` : "Pick a Metric to put it into the formula where the cursor is."} items={choices.map((c) => ({ key: c.slug, name: c.name, detail: PERIOD_LABEL[c.period] }))} onPick={pick} />
        <p className="text-xs text-muted-foreground">
          To compare with the period before, press <code>change( )</code> or <code>prev( )</code> and then a Metric. <code>change({"{odometer}"})</code> is this period&rsquo;s value minus the previous period&rsquo;s, <code>prev({"{odometer}"})</code> the previous period&rsquo;s value. For example <code>change({"{odometer}"}) / 7</code> gives the kilometres a day from a weekly reading. A Metric like this is shown by its own period only.
        </p>
        <p className="text-xs text-muted-foreground">
          <code>target({"{commit}"})</code> is the target of that Metric for the period: its Target Series value, else its Target Range when it has one bound. For example <code>target({"{commit}"}) - {"{commit}"}</code> for what is still missing.
        </p>
      </div>
    </div>
  );
}
