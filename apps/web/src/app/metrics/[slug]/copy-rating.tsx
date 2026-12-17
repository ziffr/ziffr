"use client";
// "Create a copy with a different Scale" (spec 0122; GLOSSARY: Rating, Scale): a Scale cannot be changed, so a Rating that needs another
// one gets a copy with its description and Workflow but no values. Only shown to someone who may create Metrics; the core checks again.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { SCALE_PRESETS } from "@ziffr/core/rating-presets";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { copyRatingWithScaleAction } from "../new/rating/actions";

/** A small panel: a name and a preset Scale for the copy (a custom list is made on the New rating page). */
export function CopyRating({ metricId, name }: { metricId: number; name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [copyName, setCopyName] = useState(`${name} (new Scale)`.slice(0, 120));
  const [preset, setPreset] = useState("1-5");
  if (!open) return <Button type="button" variant="outline" className="min-h-11 self-start" onClick={() => setOpen(true)}>Create a copy with a different Scale</Button>;
  return (
    <div className="stock grid gap-3 rounded-[var(--radius-card)] p-4 text-sm">
      <p className="text-muted-foreground">The Scale can’t be changed, so this makes a new Rating with the same description. No values are copied; the original stays as it is.</p>
      <div><Label htmlFor="copy-rating-name" className="mb-1.5 block">Name of the copy</Label><Input id="copy-rating-name" value={copyName} maxLength={120} onChange={(e) => setCopyName(e.target.value)} className="max-sm:min-h-11 max-sm:text-base" /></div>
      <div><Label htmlFor="copy-rating-scale" className="mb-1.5 block">Scale</Label><NativeSelect id="copy-rating-scale" value={preset} onChange={(e) => setPreset(e.target.value)} className="w-full">{Object.entries(SCALE_PRESETS).map(([id, p]) => <option key={id} value={id}>{p.name}</option>)}</NativeSelect></div>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="button" className="min-h-11" disabled={pending} onClick={() => start(async () => {
          setError(null);
          try {
            const made = await copyRatingWithScaleAction(metricId, { name: copyName, scalePreset: preset, steps: [] });
            if (isActionError(made)) { setError(made.error); return; }
            router.push(`/metrics/${made.slug}?created=1`);
          } catch { setError(UNEXPECTED); }
        })}>Create the copy</Button>
        <Button type="button" variant="ghost" className="min-h-11" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </div>
  );
}
