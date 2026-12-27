"use client";
// What a partner's Starter Kit says before it is installed (GLOSSARY: Kit Price, Kit Trial, Partner Lead): its price,
// and the choice to send one's own name and address to the partner. Unticked until the person ticks it.
import type { ShownTerms } from "@ziffr/core/kit-lock";
import { NativeCheckbox } from "@/components/ui/native-checkbox";

/** The price, the words about it and the trial, read from the signed file, with the tick that confirms them. */
export function PartnerPrice({ terms, checked, onChange }: { terms: ShownTerms; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="rounded-[var(--radius-control)] border border-input p-2.5 text-sm [overflow-wrap:anywhere]">
      <p className="font-medium">{terms.price}</p>
      {terms.priceDescription && <p>{terms.priceDescription}</p>}
      <p className="text-xs text-muted-foreground">Free to try for {terms.trialDays} days, then it needs an Unlock Code from the publisher. Ziffr charges nothing.</p>
      <label className="mt-1 flex min-h-11 items-start gap-2 sm:min-h-0">
        <NativeCheckbox checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5" />
        <span>I have read the price and the free trial.</span>
      </label>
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
