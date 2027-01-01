"use client";
// What Ziffr found, above the search on Analyze (GLOSSARY: Heads-up, Slide-over; the owner's words of 2027-01-01): the strongest
// Heads-ups written out, each a link to its answer, and "See all" opens the whole list in the side panel (`?panel=headsups` opens it
// from a link). With none there is no block. The rows and the list are built on the server from what the person may see and handed in;
// this component draws a block and a panel around them and holds no data of its own.
import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { useSlideOver } from "@/components/slide-over-host";
import { useOpenPanel, writePanel } from "@/lib/panel-param";
import { Button } from "@/components/ui/button";

/** What the block says: how many Heads-ups there are, or why there is no count. */
export type HintState = { kind: "count"; count: number } | { kind: "off" } | { kind: "unread" };

/** The block. `top` are the rows written out on the page, `children` the whole list, shown in the side panel. */
export function HeadsUpsHint({ state, top, children }: { state: HintState; top?: ReactNode; children?: ReactNode }) {
  const panel = useSlideOver();
  const asked = useOpenPanel() === "headsups";
  const handled = useRef(false);
  const look = state.kind === "count" && state.count > 0;
  const show = () => panel.open({ title: "Heads-ups", description: "What Ziffr noticed in the Metrics you can see.", content: children });
  // `?panel=headsups` opens the list once and leaves the address clean (with nothing to look at, nothing opens).
  useEffect(() => {
    if (!asked) { handled.current = false; return; }
    if (handled.current) return;
    handled.current = true;
    if (look) show();
    writePanel(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- opens once per request
  }, [asked]);
  if (state.kind === "count" && !look) return null;
  if (state.kind !== "count") {
    return (
      <p role={state.kind === "unread" ? "status" : undefined} className="text-sm text-muted-foreground">
        {state.kind === "unread" ? "Heads-ups could not be read just now." : <>You turned Heads-ups off for yourself. Turn them on under <Link href="/settings/emails" className="underline underline-offset-4">Emails</Link>.</>}
      </p>
    );
  }
  return (
    <section data-found aria-labelledby="heads-ups-heading" className="space-y-2">
      <h2 id="heads-ups-heading" className="text-2xl font-semibold text-balance">What we found for you</h2>
      {top}
      <Button type="button" variant="link" onClick={show} aria-haspopup="dialog" className="min-h-11 px-0">{state.count > 2 ? `See all ${state.count}` : "More on these"}</Button>
    </section>
  );
}
