"use client";
// "Made for" (spec 0073, decision 13; GLOSSARY: Made For, Pack Draft): under a draft's preview, the sizes of screen its
// creator says the Pack is made for and their tick that they looked at them. The core checks the person and the answer
// again, and keeps the tick only while what it was given about stays as it was.
import { useId, useTransition } from "react";
import { toast } from "sonner";
import { saveDraftMadeFor } from "@/app/pack-draft-actions";
import { shown, unwrap } from "@/lib/action-error";
import type { PackDraftMadeFor } from "@ziffr/core/pack-draft-made-for";
import type { PackSize } from "@ziffr/pack";

const CHOICES: { label: string; sizes: PackSize[] }[] = [
  { label: "Desktop", sizes: ["desktop"] }, { label: "Phone", sizes: ["phone"] }, { label: "Both", sizes: ["desktop", "phone"] },
];

const ROW = "inline-flex min-h-11 items-center gap-2 md:min-h-9";

/** The choice and the tick, each saved as it is made. Another choice takes the tick away. */
export function MadeFor({ id, madeFor }: { id: string; madeFor: PackDraftMadeFor }) {
  const name = useId();
  const [pending, start] = useTransition();
  const save = (sizes: PackSize[], looked: boolean) => start(async () => {
    try {
      unwrap(await saveDraftMadeFor(id, { seen: madeFor.updatedAt, sizes, looked }));
    } catch (e) {
      toast.error("Not saved", { description: shown(e) });
    }
  });
  return (
    <fieldset disabled={pending} className="space-y-1">
      <legend className="font-medium">Made for</legend>
      <p className="text-muted-foreground">Whoever installs your Pack reads this as your statement. Changing what is in the Pack, its guide or its set-up clears the tick.</p>
      <div className="flex flex-wrap gap-x-5">
        {CHOICES.map((c) => (
          <label key={c.label} className={ROW}>
            <input type="radio" name={name} checked={madeFor.sizes.join() === c.sizes.join()} onChange={() => save(c.sizes, false)} className="accent-[var(--foreground)]" /> {c.label}
          </label>
        ))}
      </div>
      <label className={ROW}>
        <input type="checkbox" checked={madeFor.looked} disabled={!madeFor.sizes.length} onChange={(e) => save(madeFor.sizes, e.target.checked)} className="accent-[var(--foreground)]" /> I looked at these sizes
      </label>
    </fieldset>
  );
}
