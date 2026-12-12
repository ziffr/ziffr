"use client";
// The "A Pack" way of the New dashboard window (spec 0072; GLOSSARY: Pack, Dashboard, Marketplace, Sample Data): cards
// of Packs that make a dashboard, one to pick, and the way to all Packs. Nothing is asked until the way is chosen. The
// core says which Packs this person is offered; a Marketplace listing is not signed, so all of it is shown as text.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, Package } from "lucide-react";
import type { DashboardPackCard } from "@ziffr/core/dashboard-pack-offer";
import { DASHBOARD_PACKS, offersPack } from "@ziffr/core/dashboard-pack-limits";
import type { PackCardDrawing } from "@ziffr/core/marketplace-drawings";
import type { NumberStyle } from "@ziffr/core/number-style";
import { drawMarketplacePacks, offerDashboardPacks } from "@/app/pack-actions";
import { marketplaceSetUpPath, packSetUpPath, PACKS_PAGE } from "@/app/use-pack/paths";
import { PackCardPicture } from "@/app/settings/starter-kits/marketplace-card";
import { buttonVariants } from "@/components/ui/button";
import { Field, FieldContent, FieldDescription, FieldLabel, FieldTitle } from "@/components/ui/field";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { unwrap } from "@/lib/action-error";
import { cn } from "@/lib/utils";

/** How many Packs one question about drawings names. */
const BATCH = 4;

/** One Pack to pick, with its drawing and the address of its own set-up. */
type OfferedPack = DashboardPackCard & { drawing: PackCardDrawing; href: string };

/** What is known of the offer: the Packs so far, whether more are on the way, and why there are none. */
export type DashboardPacks = { packs: OfferedPack[]; looking: boolean; problem: "unreachable" | "failed" | null };

const START: DashboardPacks = { packs: [], looking: true, problem: null };

/** The offer, asked for once `wanted` is first true and kept while the window is open; asked again after it failed. */
export function useDashboardPacks(wanted: boolean): DashboardPacks {
  const [offer, setOffer] = useState<DashboardPacks>(START);
  const asked = useRef(false);
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => { open.current = false; };
  }, []);
  useEffect(() => {
    if (!wanted || asked.current) return;
    asked.current = true;
    const failed = (problem: "unreachable" | "failed") => {
      asked.current = false;
      setOffer({ packs: [], looking: false, problem });
    };
    void (async () => {
      setOffer(START);
      let got;
      try {
        got = unwrap(await offerDashboardPacks());
      } catch {
        return failed("failed");
      }
      if (got.from === "included") {
        return setOffer({ packs: got.packs.map((p) => ({ ...p, href: packSetUpPath(p.id) })), looking: false, problem: null });
      }
      if (!got.reachable) return failed("unreachable");
      // A listing does not say what a Pack holds: its drawing does. A few at a time, and no more once enough are found.
      const packs: OfferedPack[] = [];
      for (let i = 0; i < got.packs.length && packs.length < DASHBOARD_PACKS.shown && open.current; i += BATCH) {
        const some = got.packs.slice(i, i + BATCH);
        let drawn: (PackCardDrawing | null)[] = [];
        try {
          drawn = unwrap(await drawMarketplacePacks(some.map((p) => ({ packId: p.id, version: p.version }))));
        } catch { /* none of these is offered */ }
        some.forEach((p, k) => {
          const drawing = drawn[k];
          if (drawing && offersPack({ ...drawing, installed: p.installed }, got.owner) && packs.length < DASHBOARD_PACKS.shown) packs.push({ ...p, drawing, href: marketplaceSetUpPath(p.id, p.version) });
        });
        setOffer({ packs: [...packs], looking: true, problem: null });
      }
      setOffer({ packs, looking: false, problem: null });
    })();
  }, [wanted]);
  return offer;
}

const PROBLEMS = {
  unreachable: "The Marketplace cannot be reached just now. A template and Empty still work.",
  failed: "The Starter Kits could not be listed just now. A template and Empty still work.",
} as const;

/** The Pack cards, one to pick, and "All Packs". */
export function DashboardPackChoices({ offer, picked, onPick, viewer, numberStyle }: {
  offer: DashboardPacks; picked: string | null; onPick: (id: string) => void; viewer: string; numberStyle: NumberStyle;
}) {
  const { packs, looking, problem } = offer;
  return (
    <div className="space-y-2.5">
      <p role="status" className={cn("text-sm text-muted-foreground", !looking && !problem && packs.length > 0 && "sr-only")}>
        {problem ? PROBLEMS[problem]
          : looking ? "Looking for Starter Kits with a dashboard…"
            : packs.length ? "Pick a Starter Kit. Its picture is drawn with sample data."
              : "No Starter Kit with a dashboard can be shown here just now."}
      </p>
      {packs.length > 0 && (
        <RadioGroup name="pack" aria-label="Starter Kits with a dashboard" value={picked} onValueChange={(v) => onPick(v as string)}>
          <ul className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3" aria-label="Starter Kits with a dashboard">
            {packs.map((p) => (
              <li key={p.id} className="min-w-0">
                <FieldLabel className="h-full items-stretch gap-0 overflow-hidden">
                  <PackCardPicture name={`${p.id}@${p.version}`} drawing={p.drawing} viewer={viewer} numberStyle={numberStyle} />
                  <Field orientation="horizontal">
                    <RadioGroupItem value={p.id} />
                    <FieldContent className="min-w-0 [overflow-wrap:anywhere]">
                      <FieldTitle>{p.name}</FieldTitle>
                      <FieldDescription>{p.description ?? p.drawing.line ?? p.summary}</FieldDescription>
                      {p.author && <FieldDescription>By {p.author}{p.newCreator ? ", New creator" : ""}</FieldDescription>}
                      {p.installed && <span className="mt-1 flex items-center gap-1 text-xs font-normal"><Check aria-hidden className="size-3" /> Installed</span>}
                    </FieldContent>
                  </Field>
                </FieldLabel>
              </li>
            ))}
          </ul>
        </RadioGroup>
      )}
      <Link href={PACKS_PAGE} className={buttonVariants({ variant: "outline" })}><Package aria-hidden /> All Starter Kits</Link>
    </div>
  );
}
