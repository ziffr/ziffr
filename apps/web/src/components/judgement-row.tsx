"use client";
// The state row of a Takeaway and its "How sure are we?" sheet (GLOSSARY: Takeaway; spec 0109, ticket 5). The words are the core's
// (takeaways/judging-words.ts), written once. The dots are decoration in one colour: filled or empty is a shape, so nothing depends on colour,
// and a screen reader reads the words, not the dots. The sheet is the shared short Slide-over: a bottom sheet on a phone.
import type { ReactNode } from "react";
import type { JudgementWords } from "@ziffr/core/takeaways/judging-words";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

/** The state, the dots and the words of how sure, on one line that wraps on a narrow screen. */
export function JudgementRow({ words: w }: { words: JudgementWords }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 widget-text-sm text-muted-foreground" data-testid="judgement-row">
      {w.state && <span className="font-medium">{w.state}</span>}
      <span aria-hidden className="tracking-widest">{w.dots}</span>
      <span className="sr-only">{w.aria}</span>
      <span aria-hidden>{w.sure}</span>
    </p>
  );
}

/** The guide's section on Ziffr's careful stance, in the app's own guide. */
const STANCE_HREF = "/guide/analyze#how-ziffr-judges-your-numbers";

/** The text button that opens the sheet: at least 44 px tall, never a hover tip. */
export function HowSureButton({ words: w, trigger, children }: { words: JudgementWords; /** In place of the sheet's title on the button. */ trigger?: ReactNode; /** Drawn in the sheet under the words: what the answer rests on. */ children?: ReactNode }) {
  return (
    <Sheet>
      <SheetTrigger className="inline-flex min-h-11 items-center text-left text-sm underline underline-offset-2">{trigger ?? w.sheet.title}</SheetTrigger>
      <SheetContent short>
        <SheetHeader>
          <SheetTitle>{w.sheet.title}</SheetTitle>
        </SheetHeader>
        <div className="space-y-3 px-4 pb-4 text-base">
          <p className="font-medium">{w.plain}</p>
          {w.sheet.lines.map((l) => <p key={l}>{l}</p>)}
          {children}
          <p><a href={STANCE_HREF} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center underline underline-offset-4">{w.sheet.stance}</a></p>
        </div>
      </SheetContent>
    </Sheet>
  );
}
