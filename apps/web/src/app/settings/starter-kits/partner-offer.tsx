"use client";
// What a partner's Starter Kit says before it is installed (GLOSSARY: Kit Price, Kit Trial, Partner Lead): its price,
// and the choice to send one's own name and address to the partner. Unticked until the person ticks it.
import { NativeCheckbox } from "@/components/ui/native-checkbox";

/** The price, the words about it and the trial; nothing for a free Starter Kit. */
export function PartnerPrice({ price, description, trialDays }: { price?: string; description?: string; trialDays?: number }) {
  if (!price) return null;
  return (
    <div className="rounded-[var(--radius-control)] border border-input p-2.5 [overflow-wrap:anywhere]">
      <p className="font-medium">{price}</p>
      {description && <p>{description}</p>}
      {Boolean(trialDays) && <p className="text-xs text-muted-foreground">Free to try for {trialDays} days, then it needs an Unlock Code from the publisher. Ziffr charges nothing.</p>}
    </div>
  );
}

/** The consent to share name and email address. Installing works without it. */
export function PartnerContact({ partner, checked, onChange }: { partner: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-start gap-2 text-sm [overflow-wrap:anywhere] sm:min-h-0">
      <NativeCheckbox checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5" />
      <span>Send my name and email address to {partner}, so they can contact me about this Starter Kit. You can add it without this.</span>
    </label>
  );
}
