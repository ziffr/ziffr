"use client";
// The sheet of questions of the Analyze screen (GLOSSARY: Analysis, Method, Metric; ticket #3175): opened from the question part of the
// sentence. It lists the questions grouped by what a person wants to know, with a search and an "All / Free" filter. A question that fits
// the canvas is chosen with a tap; one that is included in the Business plan is a dashed row that opens to the way to the Plan page (Owners
// and Admins) or to whom to ask (everyone else) and never runs; one that cannot work yet stays greyed with its reason. The list is what the
// core gave this person: it names no Metric they may not see. Choosing a question only changes the sentence; nothing is run here.
import { useState } from "react";
import Link from "next/link";
import { Lock, Search } from "lucide-react";
import type { EntryView, PickerList } from "@ziffr/core/analysis-picker";
import { FREE_ANALYSES } from "@ziffr/core/analyses-list";
import { STANCE_HREF } from "@/components/judgement-row";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { PHRASES } from "./sentence";
import { ShortHelp } from "./short-help";
import { StandingEntry } from "./standing-entry";

/** Under an opened locked question: the way to the Plan page for who may open it, a calm line for everyone else. Nothing runs from here. */
export function LockedHelp({ help }: { help: PickerList["planHelp"] }) {
  return help === "link"
    ? <Link href="/settings/plan" className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}>See the Business plan</Link>
    : <p className="text-xs text-muted-foreground">This question is part of the Business plan. Ask an Owner of this Workspace about it.</p>;
}

const isFree = (id: string) => (FREE_ANALYSES as readonly string[]).includes(id);

function Row({ e, help, onPick }: { e: EntryView; help: PickerList["planHelp"]; onPick: (id: EntryView["id"]) => void }) {
  const [more, setMore] = useState(false);
  const ok = e.fit.ok;
  const panel = `locked-${e.id}`;
  if (e.locked) {
    return (
      <li className="rounded-[var(--radius-card)] border border-dashed border-[var(--border)] text-sm text-muted-foreground">
        <Button type="button" variant="ghost" aria-expanded={more} aria-controls={panel} onClick={() => setMore(!more)} className="h-auto min-h-11 w-full min-w-0 items-start justify-start gap-1.5 whitespace-normal p-2.5 text-left font-normal">
          <Lock aria-hidden className="mt-0.5 size-3 shrink-0" />
          <span className="min-w-0 flex-1">
            <span dir="auto" className="block break-words font-medium">{e.generic}</span>
            <span dir="auto" className="block break-words text-xs font-normal">{e.technical}</span>
            <span className="block text-xs font-medium text-foreground/80">Included in Business</span>
          </span>
        </Button>
        {more && <div id={panel} className="space-y-2 border-t border-[var(--border)] p-2.5 text-xs"><p>{e.sentence}</p><LockedHelp help={help} /></div>}
      </li>
    );
  }
  return (
    <li className={cn("rounded-[var(--radius-card)] text-sm", ok ? "stock" : "border border-dashed border-[var(--border)] text-muted-foreground")}>
      <Button type="button" variant="ghost" disabled={!ok} onClick={() => onPick(e.id)} className="h-auto min-h-11 w-full min-w-0 items-start justify-start whitespace-normal p-2.5 text-left font-normal disabled:cursor-not-allowed">
        <span className="min-w-0 flex-1">
          <span dir="auto" className={cn("block break-words font-medium", ok && "text-foreground")}>{e.name}</span>
          <span dir="auto" className="block break-words text-xs font-normal text-muted-foreground">{e.technical}</span>
          {ok && <span dir="auto" className="block break-words text-xs font-normal text-muted-foreground">{e.sentence}</span>}
          {!ok && <span dir="auto" className="block break-words text-xs text-foreground/80" role="note">{e.short ? e.short.words : <><span className="font-medium">Not now.</span> {e.fit.reason}</>}</span>}
        </span>
      </Button>
      {!ok && <ShortHelp entry={e} />}
    </li>
  );
}

/** The sheet: search, All / Free, the questions in groups, the upsell for the locked ones at the end. `onPick` is told the question chosen. */
export function QuestionSheet({ open, onOpenChange, list, failed, writes, onPick }: { open: boolean; onOpenChange: (open: boolean) => void; list: PickerList | null; failed: boolean; /** Owner or Admin: the way into the Playground at the end. */ writes: boolean; onPick: (id: EntryView["id"]) => void }) {
  const [q, setQ] = useState("");
  const [free, setFree] = useState(false);
  const all = list?.groups.flatMap((g) => g.entries) ?? [];
  const locked = all.filter((e) => e.locked).length;
  const words = q.trim().toLowerCase();
  const shown = (list?.groups ?? []).map((g) => ({ ...g, entries: g.entries.filter((e) => (!free || isFree(e.id)) && (!words || `${e.name} ${e.generic} ${e.technical} ${e.sentence} ${PHRASES[e.id]}`.toLowerCase().includes(words))) })).filter((g) => g.entries.length > 0);
  const ticked = list?.standing?.ticked ?? [];
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto w-full max-w-xl overflow-y-auto sm:rounded-[var(--radius-card)] sm:border sm:bottom-4">
        <SheetHeader>
          <SheetTitle>Choose a question</SheetTitle>
          <SheetDescription>What fits your Metrics comes first. <a href={STANCE_HREF} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4">How Ziffr judges your numbers</a></SheetDescription>
        </SheetHeader>
        <div className="space-y-3 px-4 pb-4">
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" value={q} onChange={(ev) => setQ(ev.target.value)} placeholder={`Search the ${all.length || ""} questions`.replace("  ", " ")} aria-label="Search the questions" className="h-11 pl-8 text-base" />
          </div>
          <div role="group" aria-label="Show" className="flex gap-2">
            <Button type="button" variant={free ? "outline" : "default"} aria-pressed={!free} onClick={() => setFree(false)} className="min-h-11">All {all.length}</Button>
            <Button type="button" variant={free ? "default" : "outline"} aria-pressed={free} onClick={() => setFree(true)} className="min-h-11">Free {all.filter((e) => isFree(e.id)).length}</Button>
          </div>
          {failed && <p role="alert" className="text-xs text-destructive">The list could not be loaded. Try again in a moment.</p>}
          {list?.notice && <p role="note" className="text-xs text-muted-foreground">{list.notice}</p>}
          {!list && !failed && <p className="text-xs text-muted-foreground">Loading the list…</p>}
          {list && ticked.length > 0 && !free && !words && <section aria-label="What fits your canvas"><h3 className="mb-1.5 text-xs font-semibold text-muted-foreground">What fits your canvas</h3><StandingEntry key={ticked.join(",")} canvas={list.canvas} suggested={ticked} calculated={list.standing?.calculated} /></section>}
          {list && shown.length === 0 && <p className="text-sm text-muted-foreground">No question has those words.</p>}
          {shown.map((g) => (
            <section key={g.want} aria-label={g.question}>
              <h3 className="mb-1.5 text-xs font-semibold text-muted-foreground">{g.question}</h3>
              <ul className="space-y-1.5">{g.entries.map((e) => <Row key={e.id} e={e} help={list?.planHelp} onPick={onPick} />)}</ul>
            </section>
          ))}
          {list && ticked.length === 0 && !free && !words && <StandingEntry key="standing" canvas={list.canvas} suggested={[]} calculated={list.standing?.calculated} />}
          {locked > 0 && !free && (
            <div className="space-y-2 rounded-[var(--radius-card)] border border-dashed border-[var(--border)] p-3 text-sm">
              <p className="font-medium">{locked} more question{locked === 1 ? " is" : "s are"} Included in Business</p>
              <LockedHelp help={list?.planHelp} />
            </div>
          )}
          {writes && <p className="border-t border-[var(--border)] pt-3 text-xs text-muted-foreground">Can&rsquo;t find the question you want? <Link href="/developer-tools/design" className="text-primary underline-offset-4 hover:underline">Write your own method</Link> in the Playground, where you try it before anyone else sees it.</p>}
        </div>
      </SheetContent>
    </Sheet>
  );
}
