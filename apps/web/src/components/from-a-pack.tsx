"use client";
// The offer of a Pack where a person starts something (spec 0072; GLOSSARY: Pack): "Start from a Pack" on an empty
// Dashboards, Metrics, Decks or Workflows page, and "From a Pack" where a Metric, a deck or a Workflow is made (the
// New dashboard window offers Packs itself, new-dashboard-packs.tsx). The layout says once, from the core's
// `mayAddPack`, whether this person is offered it; everywhere else it only draws the link.
import { createContext, useContext } from "react";
import Link from "next/link";
import { Package } from "lucide-react";
import { PACKS_PAGE, PICK_FROM_PACK_PAGE } from "@/app/use-pack/paths";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const Offered = createContext(false);

/** Says for everything below whether the person may add a Pack. Without it, nothing is offered. Only a yes or no goes
 * to the browser; the Packs page and the core decide again who may add one. */
export function PackOffers({ may, children }: { may: boolean; children: React.ReactNode }) {
  return <Offered.Provider value={may}>{children}</Offered.Provider>;
}

/** Whether the person is offered a Pack here, for a screen that offers one in its own words. */
export const usePackOffered = (): boolean => useContext(Offered);

/** The link to Packs, for those who may add one; nothing for everyone else. `start` is the wording of an empty page. */
export function FromAPack({ start = false, variant = "outline", className }: { start?: boolean; variant?: "outline" | "ghost"; className?: string }) {
  const may = useContext(Offered);
  if (!may) return null;
  return (
    <Link href={PACKS_PAGE} className={cn(buttonVariants({ variant }), className)}>
      <Package aria-hidden /> {start ? "Start from a Pack" : "From a Pack"}
    </Link>
  );
}

/** The same offer as one of the cards at the top of New metric, where single Metrics of a Pack are picked. */
export function FromAPackCard() {
  const may = useContext(Offered);
  if (!may) return null;
  return (
    <Link href={PICK_FROM_PACK_PAGE} className="mb-3 flex items-center gap-3 rounded-[var(--radius-card)] border border-dashed border-[var(--color-rule-2)] p-4 hover:bg-muted/40">
      <Package aria-hidden className="size-5 text-muted-foreground" />
      <div>
        <div className="font-medium">From a Pack</div>
        <div className="text-xs text-muted-foreground">Ready-made Metrics for your kind of work: take one or a few.</div>
      </div>
    </Link>
  );
}
