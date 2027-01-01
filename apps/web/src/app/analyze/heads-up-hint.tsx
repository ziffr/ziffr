"use client";
// What Ziffr found, at the top of Analyze (GLOSSARY: Heads-up, Slide-over; the owner's words of 2027-01-01): one line with a bulb
// that says how many things are worth a look and opens the list in the side panel (`?panel=headsups` opens it from a link). With none
// there is no line. The list is built on the server from what the person may see and handed in as `children`; this component draws the
// line and a panel around the list and holds no data of its own.
import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, Lightbulb } from "lucide-react";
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
  return (
    <Button type="button" variant="outline" data-found onClick={show} aria-haspopup="dialog" className="h-auto min-h-14 w-full justify-start gap-3 px-4 py-3 text-left text-base whitespace-normal">
      <Lightbulb aria-hidden className="size-6 shrink-0 text-[var(--color-warn,currentColor)]" />
      <span className="min-w-0 flex-1 font-semibold">Ziffr found {state.count === 1 ? "1 thing" : `${state.count} things`} worth a look</span>
      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </Button>
  );
}
