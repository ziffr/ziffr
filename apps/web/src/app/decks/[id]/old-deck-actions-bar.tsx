"use client";
// What can be done with a deck made with the old editor (GLOSSARY: Deck; spec 0069): make its slides again, and for its
// owner share it, see its View Links and delete it. The core checks each of these again.
import { useState, useTransition, type ComponentProps } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { makeSlidesAgain } from "@/app/made-deck-actions";
import { ShareSheet } from "@/components/share-sheet";
import { Button, buttonVariants } from "@/components/ui/button";
import { useShowViewLinks } from "@/components/view-links";
import { shown, unwrap } from "@/lib/action-error";
import { DeleteDeckDialog } from "./delete-deck";

type Sharing = Pick<ComponentProps<typeof ShareSheet>, "ownerId" | "people" | "shares" | "groups" | "reveals" | "canInvite">;

/** The buttons under an old deck's name; `sharing` is sent to its owner alone, `canMake` to whoever may create. */
export function OldDeckActions({ id, name, canMake, sharing, promote = null }: { id: number; name: string; canMake: boolean; sharing: Sharing | null; promote?: string | null }) {
  const showLinks = useShowViewLinks();
  const [busy, start] = useTransition();
  const [deleting, setDeleting] = useState(false);
  const again = () => start(async () => {
    try {
      unwrap(await makeSlidesAgain(id));
    } catch (err) {
      toast.error(shown(err));
    }
  });
  return (
    <div className="mb-6 flex flex-wrap gap-3 [&_button]:min-h-11">
      {canMake && <Button type="button" disabled={busy} onClick={again}>Make the slides again</Button>}
      {sharing && <ShareSheet objectType="deck" objectId={id} name={name} {...sharing} />}
      {sharing && <Button type="button" variant="outline" onClick={() => showLinks("deck", id)}>View links</Button>}
      {sharing && <Button type="button" variant="outline" onClick={() => setDeleting(true)}>Delete deck</Button>}
      {promote && <Link href={promote} className={buttonVariants({ variant: "outline", className: "min-h-11" })}>Promote…</Link>}
      {deleting && <DeleteDeckDialog deckId={id} name={name} made={false} onClose={() => setDeleting(false)} />}
    </div>
  );
}
