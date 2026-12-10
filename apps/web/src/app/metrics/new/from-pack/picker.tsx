"use client";
// Ticking the Metrics of one installed Pack (ticket 1568; GLOSSARY: Pack, Metric Catalog). What a ticked Metric is
// calculated from is shown ticked too. An entry already made says so, and making it a second time is asked first
// (ticket 1579). Only keys are sent; the core decides what is made.
import { Checkbox } from "@/components/ui/checkbox";
import { useState } from "react";
import Link from "next/link";
import type { PickEntry, PickPack, PickResult } from "@ziffr/core/pack-pick";
import { PERIOD_LABEL } from "@ziffr/core/periods";
import type { Period } from "@ziffr/core/types";
import { pickMetrics } from "@/app/pack-setup-actions";
import { Button } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";

const link = "inline-flex min-h-11 items-center underline sm:min-h-8";
const ALREADY_SHOWN = 3;

/** One Pack's Metrics as a list to tick, with the button that makes them and what was made. */
export function PackPicker({ pack, max, start = [] }: { pack: PickPack; max: number; start?: string[] }) {
  // `start` is a Metric chosen in the suggestions of New metric: ticked, not made, until the person presses the button.
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set(start));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<PickResult | null>(null);
  const [asking, setAsking] = useState(false);
  const needed = new Set(pack.entries.filter((e) => ticked.has(e.key)).flatMap((e) => e.needs));
  const all = new Set([...ticked, ...needed]);
  const second = pack.entries.filter((e) => all.has(e.key) && e.made.length > 0);
  const nameOf = (key: string) => pack.entries.find((e) => e.key === key)?.name ?? key;
  const count = all.size ? `Make ${all.size} ${all.size === 1 ? "Metric" : "Metrics"}` : "Make Metrics";

  const toggle = (key: string, on: boolean) => {
    const next = new Set(ticked);
    if (on) next.add(key); else next.delete(key);
    setTicked(next);
    setAsking(false);
  };
  const make = async (again: string[]) => {
    setAsking(false);
    setBusy(true);
    setError(null);
    setMade(null);
    try {
      setMade(unwrap(await pickMetrics(pack.installId, [...all], again)));
      setTicked(new Set());
    } catch (e) {
      setError(shown(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label={pack.name} className="stock rounded-[var(--radius-card)] p-4 sm:p-5">
      <h2 className="font-medium break-words">{pack.name}</h2>
      <ul className="mt-2 divide-y divide-[var(--border)]">
        {pack.entries.map((e) => (
          <li key={e.key}>
            <label className="flex min-h-11 items-start gap-3 py-2 text-sm">
              <Checkbox className="mt-0.5" checked={all.has(e.key)} disabled={busy || needed.has(e.key) || e.onePer !== null} onCheckedChange={(v) => toggle(e.key, v)} />
              <span className="min-w-0 break-words">
                <span className="block font-medium">{e.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {[PERIOD_LABEL[e.period as Period], e.unit].filter(Boolean).join(", ")}
                </span>
                {e.onePer !== null
                  ? <span className="block text-xs text-muted-foreground">Made once for each {e.onePer}: use Choose parts yourself on the Packs page.</span>
                  : e.needs.length > 0 && <span className="block text-xs text-muted-foreground">Calculated: also makes {e.needs.map(nameOf).join(", ")}.</span>}
                {needed.has(e.key) && <span className="block text-xs">Needed by a ticked Metric.</span>}
              </span>
            </label>
            {e.made.length > 0 && <Already made={e.made} />}
          </li>
        ))}
      </ul>
      {all.size > max && <p role="alert" className="mt-2 text-sm">Pick fewer: at most {max} Metrics are made at once, needed ones included.</p>}
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      {asking ? (
        <div role="group" aria-label="Make a second time?" className="mt-3 rounded-[var(--radius-control)] border border-input p-3 text-sm">
          <p role="alert" className="break-words">Already made: <strong>{second.map((e) => e.name).join(", ")}</strong>. Going on makes a second one of {second.length === 1 ? "it" : "each"}; a calculated Metric you make here reads the new ones.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button className="max-sm:min-h-11 max-sm:w-full" onClick={() => make(second.map((e) => e.key))}>{count} anyway</Button>
            <Button variant="outline" autoFocus className="max-sm:min-h-11 max-sm:w-full" onClick={() => setAsking(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <Button className="mt-3 max-sm:min-h-11 max-sm:w-full" disabled={busy || !all.size || all.size > max} onClick={() => (second.length ? setAsking(true) : make([]))}>
          {busy ? "Making…" : count}
        </Button>
      )}
      {made && <Made made={made} />}
    </section>
  );
}

/** The Metrics already made from an entry, the first few linked. Outside the label, so a link never ticks the box. */
function Already({ made }: { made: PickEntry["made"] }) {
  return (
    <p className="-mt-2 flex flex-wrap items-center gap-x-3 pl-7 text-xs">
      <span className="text-muted-foreground">Already made:</span>
      {made.slice(0, ALREADY_SHOWN).map((m) => <Link key={m.slug} href={`/metrics/${m.slug}`} className={`${link} min-w-11 break-words`}>{m.name}</Link>)}
      {made.length > ALREADY_SHOWN && <span>and {made.length - ALREADY_SHOWN} more</span>}
    </p>
  );
}

/** What was made, with what to do next. */
function Made({ made }: { made: PickResult }) {
  return (
    <div role="status" className="mt-3 rounded-[var(--radius-control)] border border-input p-3 text-sm">
      <p className="font-medium">Made. You own them; nobody is asked for a value yet.</p>
      <ul className="flex flex-wrap gap-x-4">
        {made.metrics.map((m) => <li key={m.slug}><Link href={`/metrics/${m.slug}`} className={link}>{m.name}</Link></li>)}
      </ul>
      {made.targetsToSet.length > 0 && (
        <>
          <p className="mt-2">Next, set the targets that calculated Metrics read:</p>
          <ul className="flex flex-wrap gap-x-4">
            {made.targetsToSet.map((m) => <li key={m.slug}><Link href={`/metrics/${m.slug}?tab=targets`} className={link}>{m.name}</Link></li>)}
          </ul>
        </>
      )}
      {(made.otherNamesLeftOut ?? []).length > 0 && <p className="mt-2 text-xs">Some other names were left out because they are already used in this Workspace: {(made.otherNamesLeftOut ?? []).map((l) => `${l.metric}: ${l.names.join(", ")}`).join("; ")}.</p>}
      {made.tagsLeftOut.length > 0 && <p className="mt-2 text-xs">Some Tags stayed off because of the Tag limits: {made.tagsLeftOut.map((l) => `${l.metric}: ${l.tags.join(", ")}`).join("; ")}.</p>}
    </div>
  );
}
