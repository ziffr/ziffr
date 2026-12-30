"use client";
// What a Pack Draft's creator sees beside the fields of "Tell people" and "Set-up questions" (spec 0073; GLOSSARY: Pack
// Draft, Starter Kit): a preview of what whoever gets the Starter Kit sees, with a number on each field and the same
// number at the spot it shows. Beside the fields where there is room, behind a button where there is not. Everything
// shown is what the person typed or what the draft already holds, drawn in the browser as text.
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** The ring on a field's spot in the preview while the field has the focus. */
const LIT = "bg-primary/10 ring-2 ring-primary";

/** A field's number. Decoration for the eye: a screen reader has the labels and headings. */
export function Num({ n }: { n: number }) {
  return <span aria-hidden data-num={n} className="inline-grid size-5 shrink-0 place-items-center rounded-full bg-primary text-[0.6875rem] font-semibold text-primary-foreground">{n}</span>;
}

/** A field with its number beside it. `at` names the spot the focus lights. */
export function Numbered({ n, at, children }: { n: number; at: string; children: React.ReactNode }) {
  return (
    <div data-at={at} className="flex items-start gap-2">
      <Num n={n} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** A spot of the preview: the number of its field and what shows there. */
export function Spot({ n, on, children }: { n: number; on: boolean; children: React.ReactNode }) {
  return (
    <div data-spot={n} data-lit={on || undefined} className={cn("flex items-start gap-2 rounded-md p-1 [overflow-wrap:anywhere]", on && LIT)}>
      <Num n={n} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** A part of the preview under its own heading, such as the card or the kit's page. */
export function SeenPart({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h4 className="text-[0.6875rem] font-semibold tracking-wide text-muted-foreground uppercase">{title}</h4>
      <div className="stock space-y-1 rounded-[var(--radius-card)] p-2.5">{children}</div>
    </section>
  );
}

/** A heading of a group of fields. */
export function GroupTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{children}</h3>;
}

/** The fields with the preview beside them. `onAt` gets the spot of the field that has the focus, read from the nearest
 * `data-at`, `data-set-up-field` or `data-number-field` around it. */
export function SeenBeside({ preview, onAt, children }: { preview: React.ReactNode; onAt: (at: string | null) => void; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="@container">
      <div className="flex flex-col gap-4 @3xl:grid @3xl:grid-cols-[minmax(0,1fr)_minmax(0,21rem)] @3xl:items-start @3xl:gap-8">
        <Button type="button" variant="outline" className="h-11 self-start @3xl:hidden" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? <><EyeOff aria-hidden /> Hide what they see</> : <><Eye aria-hidden /> See what they see</>}
        </Button>
        <aside aria-label="What your users see" className={cn("min-w-0 space-y-3 text-sm @3xl:sticky @3xl:top-4 @3xl:order-2 @3xl:max-h-[calc(100dvh-2rem)] @3xl:overflow-y-auto @3xl:p-0.5", !open && "hidden @3xl:block")}>
          <h3 className="font-semibold">What your users see</h3>
          {preview}
        </aside>
        <div className="min-w-0 @3xl:order-1" onFocus={(e) => {
          const at = (e.target as Element).closest<HTMLElement>("[data-at],[data-set-up-field],[data-number-field]");
          onAt(at ? at.dataset.at ?? at.dataset.setUpField ?? "numbers" : null);
        }}>{children}</div>
      </div>
    </div>
  );
}
