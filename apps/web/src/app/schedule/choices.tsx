// Choices on the Schedule (GLOSSARY: Schedule): links and plain forms, so a quarter and its filters can be linked and
// nothing needs a script. The chosen one is marked with `aria-current` and bold, never by colour alone.
import Link from "next/link";
import { buttonVariants, Button } from "@/components/ui/button";
import { PickSelect } from "./pick-select";

/** What the address of the Schedule may carry: the quarter ("2026-Q4"), "1" for the earlier days of the current quarter, the groups shown (comma-separated) and the Workflow and Metric. */
export type Params = { q?: string; earlier?: string; show?: string; workflow?: string; metric?: string };

/** The address of the Schedule with some choices changed; empty ones are left out. */
export function href(sp: Params, change: Params): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...sp, ...change })) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `/schedule?${s}` : "/schedule";
}

/** Which groups to show, as links that switch each one on or off (all on is the normal). `chosen` are the groups on now. */
export function ShowToggles({ options, chosen, make }: { options: { id: string; label: string }[]; chosen: string[]; make: (next: string[]) => string }) {
  return (
    <nav aria-label="Show" className="flex flex-wrap items-center gap-1.5 text-sm">
      <span className="text-muted-foreground">Show</span>
      {options.map((o) => {
        const on = chosen.includes(o.id);
        return <Link key={o.id} href={make(on ? chosen.filter((c) => c !== o.id) : [...chosen, o.id])} aria-current={on ? "true" : undefined} className={buttonVariants({ variant: on ? "default" : "outline", size: "sm" })}>{o.label}</Link>;
      })}
    </nav>
  );
}

/** A select that reloads the page with the choice (a form; the Show button is for browsers without scripts). */
export function Pick({ name, label, value, options, sp }: { name: keyof Params; label: string; value: string; options: { id: string; label: string }[]; sp: Params }) {
  return (
    <form action="/schedule" className="flex items-center gap-1 text-sm max-sm:w-full">
      {Object.entries(sp).filter(([k, v]) => k !== name && v).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <label className="text-muted-foreground max-sm:w-20 max-sm:shrink-0" htmlFor={`pick-${name}`}>{label}</label>
      <PickSelect id={`pick-${name}`} name={name} defaultValue={value} className="max-sm:min-w-0 max-sm:flex-1">
        <option value="">All</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      </PickSelect>
      <noscript><Button type="submit" variant="outline" className="max-sm:h-11 max-sm:shrink-0">Show</Button></noscript>
    </form>
  );
}

