"use client";
// "Select all" and "Select none" over a long list of checkboxes (GLOSSARY: Metric, Submitter), with a field to narrow it.
// Display only; the core checks every choice again.
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** From this many entries the list gets its filter field. */
export const FIND_FROM = 10;

/** The entries whose name holds what was typed. */
export function matching<T extends { name: string }>(items: T[], find: string): T[] {
  const q = find.trim().toLowerCase();
  return q ? items.filter((i) => i.name.toLowerCase().includes(q)) : items;
}

/** What is ticked after "Select all": the earlier ticks, then the shown ones in order, up to `max`. */
export function tickShown<I>(ticked: I[], shown: I[], max = Infinity): I[] {
  const more = shown.filter((id) => !ticked.includes(id));
  return [...ticked, ...more.slice(0, Math.max(0, max - ticked.length))];
}

/** Both buttons work on the entries the filter shows; a tick hidden by the filter stays. `max` is what the list takes at once. */
export function TickAll<I>({ items, ticked, onChange, find, onFind, findLabel, max }: { items: { id: I; name: string }[]; ticked: I[]; onChange: (ids: I[]) => void; find: string; onFind: (v: string) => void; findLabel: string; max?: number }) {
  if (items.length < 2) return null;
  const shown = matching(items, find).map((i) => i.id);
  const full = max !== undefined && ticked.length >= max && shown.some((id) => !ticked.includes(id));
  return (
    <div className="space-y-2">
      {items.length > FIND_FROM && (
        // Enter narrows the list; it must not send the form around it.
        <Input type="search" aria-label={findLabel} placeholder={findLabel} value={find} onChange={(e) => onFind(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} className="h-11 text-base md:text-sm" />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" className="min-h-11" disabled={full || shown.every((id) => ticked.includes(id))} onClick={() => onChange(tickShown(ticked, shown, max))}>Select all</Button>
        <Button type="button" variant="outline" size="sm" className="min-h-11" disabled={!shown.some((id) => ticked.includes(id))} onClick={() => onChange(ticked.filter((id) => !shown.includes(id)))}>Select none</Button>
        {items.length > FIND_FROM && <span className="text-xs text-muted-foreground" role="status">{ticked.length} ticked</span>}
      </div>
      {full && <p className="text-xs text-muted-foreground" role="status">At most {max} at once.</p>}
    </div>
  );
}
