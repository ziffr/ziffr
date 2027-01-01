"use client";
// The answer to one question on the Analyze page (GLOSSARY: Analyze, Takeaway; spec 0153): the headline, how strong it is where the
// result says so, the picture, and what can be done with it. The values and "why?" open a panel at the side (the whole screen on a
// phone). Only what the core returned to this person is shown.
import { useState, useTransition } from "react";
import Link from "next/link";
import { MoreHorizontal } from "lucide-react";
import type { PickerRun } from "@ziffr/core/analysis-picker";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { YearStart } from "@ziffr/core/periods";
import { HowSure } from "@/components/takeaway-view";
import { FullScreenDialog } from "@/components/full-screen";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ResultCharts } from "@/views/result";
import { keepAsWidget } from "./save-widget";
import { strengthWords } from "./words";

/** A result the core gave. */
export type Done = Extract<PickerRun, { ok: true }>;
/** How the Workspace writes its numbers and names its periods. */
export type Writing = { style: NumberStyle; yearStart: YearStart };

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The answer: headline, strength or basis, picture and actions; `children` are the optional inputs and the ways on. */
export function Answer({ done, title, name, slug, developer, writing, children }: { done: Done; title: string; name: string; slug: string | null; developer: boolean; writing: Writing; children?: React.ReactNode }) {
  const t = done.takeaway;
  const [panel, setPanel] = useState<"numbers" | "sure" | null>(null);
  const [full, setFull] = useState(false);
  const [pending, start] = useTransition();
  const refused = t.kind === "refusal";
  const strength = t.strengthText ? strengthWords(t.strengthText) : null;
  const chart = !!t.chart && t.chart.length > 0;
  const draw = <ResultCharts chart={t.chart} describedBy="answer-headline" style={writing.style} yearStart={writing.yearStart} />;
  const basis = t.basis ? `${t.basis[0].toUpperCase()}${t.basis.slice(1)}.` : null;
  const keep = () => {
    const proposed = window.prompt("Keep on a Dashboard. Name it:", title);
    if (proposed) start(() => keepAsWidget(done.widget!, proposed));
  };
  return (
    <div className="space-y-4">
      <h1 id="answer-headline" dir="auto" className="text-2xl font-semibold text-balance break-words">{refused ? "We can't tell from these values yet." : t.sentence}</h1>
      {refused && <p className="text-muted-foreground">{t.refusal}</p>}
      {strength ? (
        <Button type="button" variant="outline" onClick={() => setPanel("sure")} className="h-auto min-h-11 max-w-full justify-start gap-2 rounded-full py-2 text-left whitespace-normal">
          <span aria-hidden className="tracking-widest">{"●".repeat(strength.dots)}{"○".repeat(3 - strength.dots)}</span>
          <span>{t.strengthText} <span className="whitespace-nowrap text-muted-foreground">· why?</span></span>
        </Button>
      ) : !refused && (done.history ?? basis) && <p className="text-sm text-muted-foreground">{done.history ?? basis}</p>}
      {[t.sees, t.help, ...t.notes, ...t.cautions].filter(Boolean).map((line) => <p key={line} className="text-sm text-muted-foreground">{line}</p>)}
      {chart && <div data-result-chart className="min-w-0">{draw}</div>}
      <div className="flex flex-wrap items-center gap-1.5">
        {done.widget && <Button type="button" disabled={pending} onClick={keep} className="min-h-11 px-2.5">Keep on a Dashboard</Button>}
        {!refused && <Button type="button" variant="outline" onClick={() => setPanel("numbers")} className="min-h-11 px-2.5">Show the values</Button>}
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button type="button" variant="outline" aria-label="More" className="size-11" />}><MoreHorizontal aria-hidden /></DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {chart && <DropdownMenuItem onClick={() => setFull(true)} className="min-h-11">Full screen</DropdownMenuItem>}
            {slug && <DropdownMenuItem render={<Link href={`/metrics/${encodeURIComponent(slug)}`} />} className="min-h-11">Open {name}</DropdownMenuItem>}
            {developer && done.recipe && <DropdownMenuItem onClick={() => download(`${done.entry}.analysis.json`, `${JSON.stringify(done.recipe, null, 2)}\n`)} className="min-h-11">Download as Analysis Recipe</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {children}
      <FullScreenDialog open={full} onOpenChange={setFull} name={title}>{draw}</FullScreenDialog>
      <Sheet open={panel !== null} onOpenChange={(o) => !o && setPanel(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto">
          <SheetHeader><SheetTitle>{panel === "sure" ? "How sure is this?" : "The values"}</SheetTitle></SheetHeader>
          <div className="space-y-3 px-4 pb-6 text-sm">
            {panel === "sure" ? (
              <>
                <p><strong className="inline-block first-letter:uppercase">{t.strengthText}.</strong> {strength?.means}</p>
                {basis && <p className="text-muted-foreground">{basis}</p>}
                {[...t.assumptions, t.track, t.footer].filter(Boolean).map((line) => <p key={line} className="text-muted-foreground">{line}</p>)}
                {!refused && <HowSure takeaway={t} />}
              </>
            ) : (
              <>
                <dl className="space-y-1.5">
                  {t.numbers.map((n) => (
                    // A value too long to sit beside its label drops under it; neither is squeezed.
                    <div key={n.label} className="flex flex-wrap items-baseline justify-between gap-x-4">
                      <dt className="min-w-0 break-words">{n.label}</dt>
                      <dd className="fig ml-auto min-w-0 max-w-full text-right break-words whitespace-normal">{n.text}</dd>
                    </div>
                  ))}
                </dl>
                {basis && <p className="text-muted-foreground">{basis}</p>}
              </>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
