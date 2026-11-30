"use client";
// Ticking the Metrics of one installed Pack (ticket 1568; GLOSSARY: Pack, Metric Catalog). What a ticked Metric is
// calculated from is shown ticked too. Only keys are sent; the core decides what is made.
import { useState } from "react";
import Link from "next/link";
import type { PickPack, PickResult } from "@ziffr/core/pack-pick";
import { PERIOD_LABEL } from "@ziffr/core/periods";
import type { Period } from "@ziffr/core/types";
import { pickMetrics } from "@/app/pack-setup-actions";
import { Button } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";

const link = "inline-flex min-h-11 items-center underline sm:min-h-8";

/** One Pack's Metrics as a list to tick, with the button that makes them and what was made. */
export function PackPicker({ pack, max }: { pack: PickPack; max: number }) {
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<PickResult | null>(null);
  const needed = new Set(pack.entries.filter((e) => ticked.has(e.key)).flatMap((e) => e.needs));
  const all = new Set([...ticked, ...needed]);
  const nameOf = (key: string) => pack.entries.find((e) => e.key === key)?.name ?? key;

  const toggle = (key: string, on: boolean) => {
    const next = new Set(ticked);
    if (on) next.add(key); else next.delete(key);
    setTicked(next);
  };
  const make = async () => {
    setBusy(true);
    setError(null);
    setMade(null);
    try {
      setMade(unwrap(await pickMetrics(pack.installId, [...all])));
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
      <ul className="mt-2 divide-y divide-[var(--color-rule-2)]">
        {pack.entries.map((e) => (
          <li key={e.key}>
            <label className="flex min-h-11 items-start gap-3 py-2 text-sm">
              <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--color-ink)]" checked={all.has(e.key)} disabled={busy || needed.has(e.key) || e.onePer !== null} onChange={(ev) => toggle(e.key, ev.target.checked)} />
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
          </li>
        ))}
      </ul>
      {all.size > max && <p role="alert" className="mt-2 text-sm">Pick fewer: at most {max} Metrics are made at once, needed ones included.</p>}
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      <Button className="mt-3 max-sm:min-h-11 max-sm:w-full" disabled={busy || !all.size || all.size > max} onClick={make}>
        {busy ? "Making…" : all.size ? `Make ${all.size} ${all.size === 1 ? "Metric" : "Metrics"}` : "Make Metrics"}
      </Button>
      {made && <Made made={made} />}
    </section>
  );
}

/** What was made, with what to do next. */
function Made({ made }: { made: PickResult }) {
  return (
    <div role="status" className="mt-3 rounded-[var(--radius-input)] border border-input p-3 text-sm">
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
      {made.tagsLeftOut.length > 0 && <p className="mt-2 text-xs">Some Tags stayed off because of the Tag limits: {made.tagsLeftOut.map((l) => `${l.metric}: ${l.tags.join(", ")}`).join("; ")}.</p>}
    </div>
  );
}
