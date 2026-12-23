"use client";
// The switch "Hide from lists" on a Metric's Settings (GLOSSARY: Hidden Metric; spec 0119): shown only to the Metric Owner
// and the Workspace Owners. It only calls the action; the core decides who may and refuses, in its own words, while the
// Metric is shared, drawn on a dashboard or deck, or offered.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { setMetricHidden } from "@/app/series-actions";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { DependsOnItLink } from "@/components/depends-on-it-link";

/** The checkbox in a 44 px label, with what it does underneath and a refusal under that. */
export function HideFromLists({ metricId, slug, hidden }: { metricId: number; slug: string; hidden: boolean }) {
  const [pending, start] = useTransition();
  const [on, setOn] = useState(hidden);
  const [refusal, setRefusal] = useState<string | null>(null);
  const router = useRouter();
  const change = (next: boolean) => {
    setRefusal(null);
    start(async () => {
      try {
        const r = await setMetricHidden(metricId, next);
        if (isActionError(r)) { setRefusal(r.error); return; }
        setOn(next);
        router.refresh();
      } catch { setRefusal(UNEXPECTED); }
    });
  };
  return (
    <div>
      <label className="flex min-h-11 items-center gap-3 sm:min-h-0">
        <NativeCheckbox className="size-5 sm:size-4" checked={on} disabled={pending} onChange={(e) => change(e.target.checked)} aria-describedby={`hide-help-${metricId}`} />
        <span>Hide from lists</span>
      </label>
      <p id={`hide-help-${metricId}`} className="mt-1 max-w-prose text-xs text-muted-foreground">It stays out of lists and pickers and can still be used in calculated Metrics.</p>
      {refusal && <p role="alert" className="mt-2 max-w-prose rounded-[var(--radius-card)] border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{refusal}</p>}
      {refusal && refusal !== UNEXPECTED && <DependsOnItLink slug={slug} className="text-sm" />}
    </div>
  );
}
