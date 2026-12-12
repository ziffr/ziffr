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
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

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
      <p className="text-muted-foreground">Whoever installs your Starter Kit reads this as your statement. Changing what is in the Starter Kit, its guide or its set-up clears the tick.</p>
      <div className="flex flex-wrap gap-x-5">
        <RadioGroup aria-label="Made for" name={name} value={CHOICES.find((c) => madeFor.sizes.join() === c.sizes.join())?.label ?? ""} onValueChange={(v) => save(CHOICES.find((c) => c.label === v)!.sizes, false)} className="flex w-auto flex-wrap gap-x-5 gap-y-0">
          {CHOICES.map((c) => (
            <label key={c.label} className={ROW}>
              <RadioGroupItem value={c.label} /> {c.label}
            </label>
          ))}
        </RadioGroup>
      </div>
      <label className={ROW}>
        <NativeCheckbox checked={madeFor.looked} disabled={!madeFor.sizes.length} onChange={(e) => save(madeFor.sizes, e.target.checked)} /> I looked at these sizes
      </label>
    </fieldset>
  );
}
