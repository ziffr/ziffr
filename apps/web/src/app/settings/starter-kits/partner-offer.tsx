"use client";
// What a partner's Starter Kit says before it is installed (GLOSSARY: Kit Price, Kit Trial, Partner Lead): its price,
// and the choice to send one's own name and address to the partner. Unticked until the person ticks it.
import type { ShownTerms } from "@ziffr/core/kit-lock";
import { NativeCheckbox } from "@/components/ui/native-checkbox";

// What happens to the trial on this install or update.
function trialWords({ had, trialDays }: ShownTerms) {
  const needs = "then it needs an Unlock Code from the publisher.";
  if (!had) return `Free to try for ${trialDays} days, ${needs}`;
  if (had.lastDay === "infinity") return "It is unlocked here already.";
  if (had.ended) return "Your trial has ended; this locks at once. It needs an Unlock Code from the publisher.";
  const day = new Date(`${had.lastDay}T00:00:00Z`).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });
  return `No new free trial: it stays open up to and including ${day}, ${needs}`;
}

/** The price, the words about it and the trial, read from the signed file, with the tick that confirms them. */
export function PartnerPrice({ terms, checked, onChange }: { terms: ShownTerms; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="rounded-[var(--radius-control)] border border-input p-2.5 text-sm [overflow-wrap:anywhere]">
      <p className="font-medium">{terms.price}</p>
      {terms.priceDescription && <p>{terms.priceDescription}</p>}
      <p className={terms.had?.ended ? "text-xs font-medium" : "text-xs text-muted-foreground"}>{trialWords(terms)} Ziffr charges nothing.</p>
      <label className="mt-1 flex min-h-11 items-start gap-2 sm:min-h-0">
        <NativeCheckbox checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5" />
        <span>I have read the price and the free trial.</span>
      </label>
    </div>
  );
}

/** The consent to share name and email address. A priced Starter Kit (`required`) is added only with it. */
export function PartnerContact({ partner, required = false, checked, onChange }: { partner: string; required?: boolean; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-start gap-2 text-sm [overflow-wrap:anywhere] sm:min-h-0">
      <NativeCheckbox checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5" />
      <span>Send my name and email address to {partner}, so they can contact me about this Starter Kit. {required ? "A priced Starter Kit can only be added with this." : "You can add it without this."}</span>
    </label>
  );
}
