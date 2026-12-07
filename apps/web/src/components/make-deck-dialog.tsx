"use client";
// "Make a deck" on a dashboard (spec 0069; GLOSSARY: Deck): Ziffr makes the slides from its Metrics. The core decides
// what the deck may hold.
import { useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { makeDeck } from "@/app/convert-actions";
import { SlideOverWindow } from "./slide-over-window";

/** The window behind "Make a deck…", in the side panel while mounted. */
export function MakeDeckDialog({ dashboardId, onClose }: { dashboardId: number; onClose: () => void }) {
  const [pending, start] = useTransition();
  const make = () => start(async () => {
    try {
      // On success the server opens the deck; only a refusal comes back.
      unwrap(await makeDeck(dashboardId));
    } catch (err) {
      if ((err as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw err;
      toast.error("No deck made", { description: shown(err) });
    }
  });
  return (
    <SlideOverWindow short title="Make a deck" description="Ziffr makes slides from this dashboard's Metrics. Their numbers change as values are recorded or corrected." onClose={onClose}>
      <form className="flex justify-end gap-2 text-sm" onSubmit={(e) => { e.preventDefault(); make(); }}>
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={pending}>Make deck</Button>
      </form>
    </SlideOverWindow>
  );
}
