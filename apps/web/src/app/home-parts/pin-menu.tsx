"use client";
// GLOSSARY: Home, Pinned Metric, View. The ⋯ menu of a pinned card on Home: how the card is drawn ("Show as"), its Quick
// look, open the Metric, unpin. The choice is the person's own and kept on the server; the core checks the pin and that the View fits.
import { useState, useTransition } from "react";
import Link from "next/link";
import { Check, Ellipsis, PanelRightOpen, PinOff, SquareArrowOutUpRight } from "lucide-react";
import type { KeyNumber } from "@ziffr/core/home-key-numbers";
import type { PinView } from "@ziffr/core/pinned-metrics";
import { setPinView, unpinMetric } from "@/app/metric-pin-actions";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { told } from "@/lib/action-toast";
import { lookPanel, writePanel } from "@/lib/panel-param";

const ITEM = "max-md:min-h-11 pointer-coarse:min-h-11";

/** The menu of one card. A card that two Ratings share names which one it opens or unpins. */
export function PinMenu({ pins, show }: { pins: NonNullable<KeyNumber["pins"]>; show: KeyNumber["show"] }) {
  const [open, setOpen] = useState(false);
  const [busy, start] = useTransition();
  const two = pins.length > 1;
  const name = two ? "Progress against target" : pins[0].name;
  const pick = (view: PinView | null) => start(async () => { told(await setPinView(pins[0].metricId, view), "Not changed"); });
  const choices: { id: PinView | null; label: string }[] = show ? [{ id: null, label: "Automatic" }, ...show.views] : [];
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      {/* Above the link that covers the card, so it is a target of its own. */}
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" disabled={busy} aria-label={`Menu for ${name}`} className="relative z-10 -my-2.5 -mr-3 size-11 shrink-0" />}>
        <Ellipsis aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {show && (
          <>
            <div role="group" aria-label="Show as">
              <div aria-hidden className="px-1.5 py-1 text-xs font-medium text-muted-foreground">Show as</div>
              {choices.map((c) => (
                <DropdownMenuItem key={c.id ?? "auto"} role="menuitemradio" aria-checked={show.chosen === c.id} onClick={() => pick(c.id)} className={ITEM}>
                  <Check aria-hidden className={show.chosen === c.id ? "" : "invisible"} /> {c.label}
                </DropdownMenuItem>
              ))}
            </div>
            <DropdownMenuSeparator />
          </>
        )}
        {pins.map((p) => (
          <DropdownMenuItem key={`look${p.metricId}`} onClick={() => writePanel(lookPanel(p.slug))} className={ITEM}>
            <PanelRightOpen aria-hidden /> {two ? `Quick look at ${p.name}` : "Quick look"}
          </DropdownMenuItem>
        ))}
        {pins.map((p) => (
          <DropdownMenuItem key={`open${p.metricId}`} render={<Link href={`/metrics/${encodeURIComponent(p.slug)}`} />} className={ITEM}>
            <SquareArrowOutUpRight aria-hidden /> {two ? `Open ${p.name}` : "Open Metric"}
          </DropdownMenuItem>
        ))}
        {pins.map((p) => (
          <DropdownMenuItem key={`unpin${p.metricId}`} onClick={() => start(async () => { told(await unpinMetric(p.metricId), "Not unpinned"); })} className={ITEM}>
            <PinOff aria-hidden /> {two ? `Unpin ${p.name}` : "Unpin"}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
