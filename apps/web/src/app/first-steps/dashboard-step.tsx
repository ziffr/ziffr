"use client";
// The chapter "Your first Dashboard" (spec 0151; GLOSSARY: First Steps, Dashboard, Widget): the person's own number drawn
// three ways by the real Widgets, the pick, and one press that makes the Dashboard; the last screen then opens it.
import { useState } from "react";
import { finishUrl } from "@ziffr/core/first-steps-screens";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { cn } from "@/lib/utils";
import { WidgetBody } from "@/views/widget-body";
import type { CanvasData } from "@ziffr/core/types";
import { makeFirstDashboard } from "./dashboard-actions";
import { ScreenHeading } from "./parts";
import { EarlierValues, type EarlierPeriod } from "./earlier-values";
import { exampleData, periodsWithValue, periodsWord, showsExample } from "./previews";

const LOOKS = [["big-number", "Big number"], ["line", "Line over time"], ["bars", "Bars"]] as const;

/** `data` carries only the person's own numbers (the server read it for them). */
export function DashboardStep({ workspaceId, firstName, metrics, data, addUrl, earlier = [] }: { workspaceId: string; firstName: string; metrics: number[]; data: CanvasData; addUrl: string | null; earlier?: EarlierPeriod[] }) {
  const [look, setLook] = useState<string>(LOOKS[0][0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title = `How should it look${firstName ? `, ${firstName}` : ""}?`;
  if (!metrics.length) {
    return (
      <>
        <ScreenHeading title="Your Dashboard needs a number first.">A Dashboard shows the numbers you follow.</ScreenHeading>
        <Button type="button" className="h-11 w-full md:h-10" onClick={() => window.location.assign(addUrl ?? finishUrl("home"))}>{addUrl ? "Add a number" : "Go to Ziffr"}</Button>
      </>
    );
  }
  const shown = data.metrics.find((m) => m.id === metrics[0]);
  const count = shown ? periodsWithValue(data, shown) : 0;
  const example = shown ? exampleData(data, shown) : data;

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const r = await makeFirstDashboard(workspaceId, look);
      if (isActionError(r)) setError(r.error);
      else return window.location.assign(finishUrl(String(r.id)));
    } catch {
      setError(UNEXPECTED);
    }
    setBusy(false);
  }

  return (
    <>
      <ScreenHeading title={title}>
        {metrics.length > 1 ? `All ${metrics.length} numbers are shown this way. ` : ""}You can change it, and add more, at any time.
        {count ? "" : " No number is in yet: the Dashboard fills in when the first one arrives."}
      </ScreenHeading>
      <RadioGroup aria-label="How the number is shown" value={look} onValueChange={(v) => setLook(v as string)} className="gap-3">
        {LOOKS.map(([template, label]) => (
          <label key={template} className="block cursor-pointer rounded-[var(--radius-card)] border border-border p-3 has-[[data-checked]]:border-foreground">
            <span className="flex min-h-11 items-center gap-3 font-medium"><RadioGroupItem value={template} />{label}</span>
            {/* Read out with the choice, as the picture below is not. */}
            {showsExample(template, count) && <span className="mb-1 block text-sm font-medium text-muted-foreground">Example, not your numbers</span>}
            {/* A picture of the choice: nothing in it takes the pointer or the keyboard. */}
            <span inert className={cn("pointer-events-none flex h-40 min-w-0 flex-col overflow-hidden", showsExample(template, count) && "opacity-60 grayscale")} aria-hidden>
              <span className="@container min-h-0 flex-1"><WidgetBody widget={{ template, metric_ids: [metrics[0]], settings: {} }} data={showsExample(template, count) ? example : data} /></span>
            </span>
          </label>
        ))}
      </RadioGroup>
      {shown && <EarlierValues workspaceId={workspaceId} metricId={shown.id} periods={earlier} word={periodsWord(shown.period)} />}
      <p role="alert" className="mt-3 text-sm text-destructive empty:mt-0">{error}</p>
      <Button type="button" className="mt-4 h-11 w-full md:h-10" disabled={busy} onClick={() => void create()}>{busy ? "Creating…" : "Create my Dashboard"}</Button>
    </>
  );
}
