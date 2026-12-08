// First Steps, "Choose a ready-made set" (spec 0067, 0080, 0093; GLOSSARY: First Steps, Pack): a search, the three that
// fit best, every one on request, and the way back to the single numbers. It draws what the core offers this person: the
// Packs' own words.
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { FirstStepsSet, FirstStepsSets } from "@ziffr/core/first-steps-sets";
import { readSets } from "../actions";
import { Quiet, Reading, useShown } from "../closing-parts";
import { Input } from "@/components/ui/input";
import { Choice, Choices, ScreenHeading } from "../parts";
import type { ScreenProps } from "./types";

/** How many sets show before "Show all". */
export const FIRST = 3;

/** The sets to choose from. */
export function SetsScreen({ context, go }: ScreenProps) {
  const ws = context.workspace?.id ?? "";
  const { data, failed, reload } = useShown(() => readSets(ws));
  // "Show all" is kept in the address, so coming back from a set finds the list as it was left.
  const all = useSearchParams().get("all") === "1";
  function showAll() {
    const query = new URLSearchParams(window.location.search);
    query.set("all", "1");
    // The entry keeps its place among the steps. Next.js's own marks stay out of what is passed: with them it would not
    // notice that the address changed.
    const { firstSteps = 0 } = (window.history.state ?? {}) as { firstSteps?: number };
    window.history.replaceState({ firstSteps }, "", `${window.location.pathname}?${query}`);
  }
  return (
    <>
      <ScreenHeading title="Choose a ready-made set">Each comes with metrics, a dashboard and reminders. You can change everything later.</ScreenHeading>
      {data ? <SetList data={data} all={all} onShowAll={showAll} onOpen={(set) => go("set", { set })} /> : <Reading failed={failed} onRetry={() => void reload()} />}
      <div className="mt-4 text-center">
        <Quiet onClick={() => go("first")}>Pick a single number instead</Quiet>
      </div>
    </>
  );
}

/** What a set's card says under its name. */
export function SetWords({ set }: { set: FirstStepsSet }) {
  return (
    <>
      <span className="block">{set.summary}</span>
      <span className="mt-1 block">{set.metrics} {set.metrics === 1 ? "metric" : "metrics"}{set.dashboards > 0 && (set.dashboards === 1 ? " and a dashboard" : ` and ${set.dashboards} dashboards`)}</span>
      {set.match && <span className="mt-1 block font-medium text-foreground">{set.match}</span>}
    </>
  );
}

type ListProps = { data: FirstStepsSets; all: boolean; onShowAll: () => void; onOpen: (id: string) => void };

/** The list as drawn from what the core handed over. */
export function SetList({ data, all, onShowAll, onOpen }: ListProps) {
  const [query, setQuery] = useState("");
  const words = query.trim().toLowerCase();
  // A search looks through every set, not only the three that show first.
  const sets = words ? data.sets.filter((s) => `${s.name} ${s.summary}`.toLowerCase().includes(words)) : data.sets;
  const shown = all || words ? sets : sets.slice(0, FIRST);
  // "Show all" goes away when pressed: the keyboard moves on to the first set it brought.
  const list = useRef<HTMLDivElement>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (!all || !asked.current) return;
    asked.current = false;
    list.current?.querySelectorAll("button")[FIRST]?.focus();
  }, [all]);
  if (!data.sets.length) return <p className="text-sm text-muted-foreground">There is no ready-made set to choose here.</p>;
  return (
    <>
      <div className="mb-3 space-y-1.5">
        <label htmlFor="fs-search" className="block text-sm font-medium">Search sets</label>
        <Input id="fs-search" type="search" value={query} autoComplete="off" className="h-11 text-base md:h-9 md:text-sm" placeholder="For example, sales or shop" onChange={(e) => setQuery(e.target.value)} />
      </div>
      {!sets.length && <p role="status" className="text-sm text-muted-foreground">No set matches “{query.trim()}”.</p>}
      <div ref={list}>
        <Choices>
          {shown.map((s) => <Choice key={s.id} title={s.name} hint={<SetWords set={s} />} onPick={() => onOpen(s.id)} />)}
        </Choices>
      </div>
      {!words && shown.length < sets.length && (
        <div className="mt-4 text-center">
          <Quiet onClick={() => { asked.current = true; onShowAll(); }}>Show all {sets.length} sets</Quiet>
        </div>
      )}
    </>
  );
}
