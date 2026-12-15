"use client";
// The Analyze screen of v0.37.0, kept while the new layout is switched off by default (ticket #3180; setting ZIFFR_ANALYZE_LAYOUT). Not changed since; the new layout is one folder up.
// The list of the methods panel (GLOSSARY: Analysis Canvas, Method; spec 0041, ticket 16; the owner's words of 2026-11-24): the
// questions grouped by what a person wants to know, as headings only. What fits the canvas comes first. A question that cannot work on the
// canvas as it is stays in the list, greyed, with the reason in one line beside it (where history is short, how close it is): never silently
// missing. Choosing a title opens it
// in place: what it tells, an example, when not to use it, what it cannot tell and how it can be wrong, and (as `children`) the fields for its settings. Only what the core gave for
// this person is shown (it names no Metric they may not see).
import Link from "next/link";
import { ChevronRight, Lock } from "lucide-react";
import type { ReactNode } from "react";
import type { EntryView, PickerList } from "@ziffr/core/analysis-picker";
import { cn } from "@/lib/utils";
import { ShortHelp } from "../short-help";
import { Button, buttonVariants } from "@/components/ui/button";

/** What a Method is and when to use it: plain text a person reads once they have chosen it. */
function EntryDetails({ e }: { e: EntryView }) {
  return (
    <div className="space-y-1.5 text-xs text-muted-foreground">
      <p><span className="font-medium text-foreground">What it tells you.</span> {e.sentence}</p>
      <p><span className="font-medium text-foreground">For example.</span> {e.example}</p>
      <div>
        <p className="font-medium text-foreground">Don&rsquo;t use it when.</p>
        <ul className="list-disc space-y-0.5 pl-4">{e.notWhen.map((d) => <li key={d}>{d}</li>)}</ul>
      </div>
      <p><span className="font-medium text-foreground">It can&rsquo;t tell you.</span> {e.cannot}</p>
      <p><span className="font-medium text-foreground">It can be wrong.</span> {e.wrong}</p>
      <p>Needs {e.needs}.</p>
    </div>
  );
}

/** Under an opened locked question, in place of its fields (spec 0116): the way to the Plan page for who may open it, a calm line for everyone else. Nothing runs from here. */
function LockedHelp({ help }: { help: PickerList["planHelp"] }) {
  return help === "link"
    ? <Link href="/settings/plan" className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}>See the Business plan</Link>
    : <p className="text-xs text-muted-foreground">This question is part of the Business plan. Ask an Owner of this Workspace about it.</p>;
}

/** One question of the list: a button with its title that fits and opens it in place, or a greyed line with its reason when it does not. `children` is its fields, shown once opened; a locked question shows the plan help in their place. */
function EntryRow({ e, open, onPick, help, children }: { e: EntryView; open: boolean; onPick: (id: EntryView["id"]) => void; help?: PickerList["planHelp"]; children?: ReactNode }) {
  const ok = e.fit.ok;
  const panel = `entry-${e.id}`;
  return (
    <li className={cn("rounded-[var(--radius-card)] text-sm", ok && !e.locked ? "stock" : "border border-dashed border-[var(--border)] text-muted-foreground", open && "ring-1 ring-foreground/30")}>
      <Button
        type="button"
        variant="ghost"
        disabled={!ok}
        aria-expanded={ok ? open : undefined}
        aria-controls={ok ? panel : undefined}
        onClick={() => onPick(e.id)}
        className="h-auto w-full min-w-0 items-start justify-start gap-1.5 whitespace-normal p-2.5 text-left font-normal disabled:cursor-not-allowed"
      >
        {ok && !e.locked
          ? <ChevronRight aria-hidden className={cn("mt-0.5 size-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
          : <Lock aria-hidden className="mt-0.5 size-3 shrink-0 text-muted-foreground" />}
        <span className="min-w-0 flex-1">
          <span dir="auto" className={cn("break-words", ok && !e.locked ? "font-medium text-foreground" : "font-medium text-muted-foreground")}>{e.name}</span>
          {/* The technical name, in small type under the question, for people who know it or want to look it up. */}
          <span dir="auto" className="block break-words text-xs font-normal text-muted-foreground">{e.technical}</span>
          {e.locked && <span dir="auto" className="block break-words text-xs font-medium text-foreground/80">Included in Business</span>}
          {!e.fit.ok && <span dir="auto" className="block break-words text-xs text-foreground/80" role="note">{e.short ? e.short.words : <><span className="font-medium">Not now.</span> {e.fit.reason}</>}</span>}
        </span>
      </Button>
      {!ok && <ShortHelp entry={e} />}
      {ok && open && <div id={panel} className="space-y-3 border-t border-[var(--border)] p-2.5"><EntryDetails e={e} />{e.locked ? <LockedHelp help={help} /> : children}</div>}
    </li>
  );
}

/** The groups of the list. `ask` renders the fields of the question that is open. */
export function PickerGroups({ list, openId, onPick, ask }: { list: PickerList; openId: EntryView["id"] | null; onPick: (id: EntryView["id"]) => void; ask: (e: EntryView) => ReactNode }) {
  return (
    <div className="space-y-4">
      {list.groups.map((g) => (
        <section key={g.want} aria-label={g.question}>
          <h3 className="mb-1.5 text-xs font-semibold text-muted-foreground">{g.question}</h3>
          <ul className="space-y-1.5">
            {g.entries.map((e) => <EntryRow key={e.id} e={e} open={openId === e.id} onPick={onPick} help={list.planHelp}>{e.locked ? null : ask(e)}</EntryRow>)}
          </ul>
        </section>
      ))}
    </div>
  );
}
