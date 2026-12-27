"use client";
// Deleting a Dashboard or Deck a Locked Kit holds (GLOSSARY: Locked Kit): its owner removes it from the closed page.
import { useState } from "react";
import { DeleteDeckDialog } from "@/app/decks/[id]/delete-deck";
import { useDeleteDashboard } from "@/components/delete-dashboard-dialog";
import { Button } from "@/components/ui/button";

/** The button and the dialog. The server renders it for the owner only, and the core checks again. */
export function LockedBoardDelete({ kind, id, name }: { kind: "dashboard" | "deck"; id: number; name: string }) {
  const [deck, setDeck] = useState(false);
  const dashboard = useDeleteDashboard(kind === "dashboard" ? { id, name, role: "owner" } : null, false);
  const open = () => (kind === "deck" ? setDeck(true) : dashboard.after[0]!.onSelect!());
  return (
    <>
      <Button variant="outline" className="min-h-11" onClick={open}>Delete {kind}…</Button>
      {dashboard.dialog}
      {deck && <DeleteDeckDialog deckId={id} name={name} onClose={() => setDeck(false)} />}
    </>
  );
}
