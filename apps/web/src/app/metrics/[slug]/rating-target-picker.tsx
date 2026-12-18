"use client";
// A Rating's Target on its Targets tab (GLOSSARY: Target Range, Rating, Step, Scale, Polarity; spec 0122, Targets for Ratings): the Step to reach, picked from
// the Scale's own Steps by name ("On track or better"), or no target. It is stored as the Step number in the one bound the Polarity fits, through the same
// operation as any Target Range; the core checks the Step again. The Scale stays fixed; the Target can be changed any time. Labels are untrusted: drawn as text.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { scaleView } from "@ziffr/core/scale-view";
import { ratingTargetColumns, ratingTargetStep, ratingTargetWords } from "@ziffr/core/rating-target";
import { updateMetricDetails } from "@/app/series-actions";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { PageCard } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";

const NONE = "none";

/** The words of a Step as a Target for a Polarity, "On track or better". */
const asTarget = (label: string, polarity: string) => `${label} ${polarity === "lower" ? "or lower" : "or better"}`;

/** The picker: a list of the Scale's Steps with a clear "No target" first, and Save. Only for someone who may edit the Metric. */
export function RatingTargetPicker({ metricId, scale, polarity, current }: { metricId: number; scale: unknown; polarity: string; current: number | null }) {
  const view = scaleView(scale, polarity);
  const [choice, setChoice] = useState(current === null ? NONE : String(current));
  const [pending, start] = useTransition();
  const router = useRouter();
  const changed = choice !== (current === null ? NONE : String(current));
  return (
    <form
      className="mt-4 grid max-w-md gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const step = choice === NONE ? null : Number(choice);
        start(async () => {
          try {
            const r = await updateMetricDetails(metricId, ratingTargetColumns(polarity, step));
            if (isActionError(r)) { toast.error("Not saved", { description: r.error }); return; }
            toast.success(step === null ? "Target removed" : "Target saved");
            router.refresh();
          } catch {
            toast.error("Not saved", { description: UNEXPECTED });
          }
        });
      }}
    >
      <Label htmlFor="rating-target">Step to reach</Label>
      <NativeSelect id="rating-target" value={choice} onChange={(e) => setChoice(e.target.value)} className="w-full">
        <option value={NONE}>No target</option>
        {view.steps.map((s) => <option key={s.value} value={String(s.value)}>{asTarget(s.label, polarity)}</option>)}
      </NativeSelect>
      <div><Button type="submit" disabled={pending || !changed}>Save target</Button></div>
    </form>
  );
}

/** The Targets tab of a Rating: what its target is now, how it is judged, and the picker for someone who may edit it. */
export function RatingTargetCard({ metricId, scale, polarity, targetMin, targetMax, canEdit, ownerName }: { metricId: number; scale: unknown; polarity: string; targetMin: unknown; targetMax: unknown; canEdit: boolean; ownerName: string }) {
  const metric = { scale, polarity, target_min: targetMin, target_max: targetMax };
  const words = ratingTargetWords(metric);
  const settable = polarity === "higher" || polarity === "lower";
  return (
    <PageCard title="Target" className="layout-reading">
      <p className="text-sm" data-testid="rating-target-now">{words ? `Target: ${words}` : "No target yet."}</p>
      <p className="mt-1 text-sm text-muted-foreground">
        A Rating&apos;s target is one Step of its Scale. Each check-in is then marked &ldquo;Target met&rdquo; when it reaches that Step or {polarity === "lower" ? "a lower" : "a better"} one, and &ldquo;Below target&rdquo; when it does not. Not applicable is never missed.
      </p>
      {!settable ? (
        <p className="mt-3 text-sm text-muted-foreground">A Rating can have a target Step only where higher or lower is better. Change &ldquo;Better when&rdquo; in Edit details first.</p>
      ) : canEdit ? (
        <RatingTargetPicker metricId={metricId} scale={scale} polarity={polarity} current={ratingTargetStep(metric)} />
      ) : (
        <p className="mt-3 text-xs text-muted-foreground">Only {ownerName} and people it is shared with as Editor change it.</p>
      )}
    </PageCard>
  );
}
