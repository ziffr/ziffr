"use client";
// Consolidate readings (GLOSSARY: Raw Record, Period Figure): shows what the core's preview says (how many readings become one
// figure, what stays readable) and asks once before folding. A folded reading cannot be taken back on its own, and the words say so.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { consolidateReadings } from "./consolidate-actions";
import { UNEXPECTED, isActionError } from "@/lib/action-error";
import { useConfirm } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";

/** The preview in words, ready written by the page from what the core returned. */
export type ConsolidateWords = { headline: string; stays: string; warning: string | null };

/** The preview and the button that confirms it; `token` names the readings the person was shown. */
export function ConsolidateReadings({ metricId, period, token, words, periodLabel }: { metricId: number; period: string; token: string; words: ConsolidateWords; periodLabel: string }) {
  const { confirm, dialog } = useConfirm();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const go = async () => {
    setError(null);
    const yes = await confirm({
      title: `Consolidate the readings of ${periodLabel}?`,
      description: `${words.headline}. ${words.stays} A folded reading cannot be taken back on its own: if the figure is wrong afterwards, propose a Correction of the figure.${words.warning ? ` ${words.warning}` : ""}`,
      confirmLabel: "Consolidate",
    });
    if (!yes) return;
    start(async () => {
      try {
        const r = await consolidateReadings(metricId, period, token);
        if (isActionError(r)) { setError(r.error); router.refresh(); return; }
        toast.success(`${r.readings} readings became one figure.`);
        router.refresh();
      } catch {
        setError(UNEXPECTED);
      }
    });
  };
  return (
    <section aria-labelledby="consolidate-title" className="mt-4 stock rounded-[var(--radius-card)] p-5">
      <h2 id="consolidate-title" className="mb-1 font-medium">Consolidate readings</h2>
      <p className="text-sm">{words.headline}.</p>
      <p className="mt-1 text-sm text-muted-foreground">{words.stays}</p>
      {words.warning && <p className="mt-1 text-sm text-muted-foreground">{words.warning}</p>}
      <p className="mt-1 text-sm text-muted-foreground">A folded reading cannot be taken back on its own. The figure does not change.</p>
      <Button type="button" variant="outline" className="mt-3 max-md:h-11" disabled={pending} onClick={go}>{pending ? "Consolidating…" : "Consolidate…"}</Button>
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      {dialog}
    </section>
  );
}
