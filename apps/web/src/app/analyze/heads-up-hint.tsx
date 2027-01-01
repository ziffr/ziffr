"use client";
// What Ziffr found, at the top of Analyze (GLOSSARY: Heads-up, Slide-over; the owner's words of 2027-01-01): one pill with a bulb
// that says how many things are worth a look and opens the list in the side panel (`?panel=headsups` opens it from a link). With none
// there is no line. The list is built on the server from what the person may see and handed in as `children`; this component draws the
// line and a panel around the list and holds no data of its own.
import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, Lightbulb } from "lucide-react";
import { useSlideOver } from "@/components/slide-over-host";
import { useOpenPanel, writePanel } from "@/lib/panel-param";
import { Button } from "@/components/ui/button";

/** What the block says: how many Heads-ups there are, or why there is no count. */
export type HintState = { kind: "count"; count: number } | { kind: "off" } | { kind: "unread" };

/** The line. `children` is the list of Heads-ups, shown in the side panel. */
export function HeadsUpsHint({ state, children }: { state: HintState; children?: ReactNode }) {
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
  // Not a card like the ones below: a warm pill as wide as its words, with a lit bulb that blinks three times.
  return (
    <div className="flex">
      <Button type="button" variant="ghost" data-found onClick={show} aria-haspopup="dialog" className="group relative inline-flex h-auto justify-start border-0 whitespace-normal hover:bg-[var(--warn-ground)] max-w-full items-center gap-2 rounded-full bg-[var(--warn-ground)] py-1 pr-3 pl-1 text-left text-xs font-medium after:absolute after:inset-x-0 after:-inset-y-2 text-foreground shadow-[0_3px_12px_-6px_var(--warn)] transition-transform hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none motion-reduce:hover:translate-y-0">
        <span aria-hidden className="relative flex size-6 shrink-0 items-center justify-center">
          <span className="absolute inset-0 rounded-full bg-[var(--warn)] opacity-40 motion-safe:animate-[ping_1.6s_ease-out_3] motion-reduce:hidden" />
          <span className="relative flex size-6 items-center justify-center rounded-full bg-[var(--warn)] text-background"><Lightbulb className="size-3.5" /></span>
        </span>
        <span className="min-w-0">Ziffr found {state.count === 1 ? "1 thing" : `${state.count} things`} worth a look</span>
        <ArrowRight aria-hidden className="size-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
      </Button>
    </div>
  );
}
