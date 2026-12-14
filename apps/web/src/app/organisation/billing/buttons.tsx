"use client";
// The Billing Owner card's buttons (GLOSSARY: Billing Owner, Organisation; spec 0114a, A4): choose a person to offer billing to,
// withdraw an offer, accept or decline one. The core decides; this only asks and says what came back in everyday words.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { shown, unwrap } from "@/lib/action-error";
import { acceptBillingOffer, declineBillingOffer, offerBilling, withdrawBillingOffer, type BillingAnswer } from "./actions";

const NOT_ALLOWED = "You cannot handle billing for this Organisation.";
const NOT_ELIGIBLE = "That person cannot take over billing. Pick someone who works in one of this Organisation's Workspaces.";

// Says what came back; true when it worked.
function said(a: BillingAnswer, done: string): boolean {
  if (a.ok) { toast.success(done); return true; }
  toast.error("That did not work", { description: a.reason === "not_eligible" ? NOT_ELIGIBLE : NOT_ALLOWED });
  return false;
}

/** "Change...": a panel (a bottom sheet on a phone) listing people the Admin already sees; naming one makes an offer. */
export function ChangeBillingOwner({ candidates, search, defaultOpen }: { candidates: { id: string; name: string }[]; search: string; defaultOpen: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button type="button" variant="outline" className="h-11 w-full md:h-9 md:w-auto" />}>Change...</SheetTrigger>
      <SheetContent short>
        <SheetHeader>
          <SheetTitle>Hand over billing</SheetTitle>
          <SheetDescription>Pick the person who should pay for this Organisation. Nothing changes until they say yes.</SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4">
          <form action="/organisation/billing" className="flex gap-2" role="search">
            <input type="hidden" name="change" value="1" />
            <Input name="q" defaultValue={search} placeholder="Name" aria-label="Search people" className="h-11 min-w-0 flex-1 text-base" />
            <Button type="submit" variant="outline" className="h-11">Search</Button>
          </form>
          {candidates.length === 0 && <p className="text-sm text-muted-foreground">{search ? "Nobody matches that." : "There is nobody else yet."}</p>}
          <ul className="flex flex-col gap-2">
            {candidates.map((c) => (
              <li key={c.id} className="flex flex-col gap-2 rounded-md border p-3">
                <span className="font-medium break-words">{c.name}</span>
                <Button type="button" variant="outline" className="h-11 w-full" disabled={pending} aria-label={`Ask ${c.name} to take over billing`} onClick={() => start(async () => {
                  try {
                    if (said(unwrap(await offerBilling(c.id)), `Asked ${c.name} to take over billing`)) { setOpen(false); router.refresh(); }
                  } catch (err) {
                    toast.error("That did not work", { description: shown(err) });
                  }
                })}>Ask to take over</Button>
              </li>
            ))}
          </ul>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** The offerer takes the offer back. */
export function WithdrawOfferButton() {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button type="button" variant="outline" className="h-11 w-full md:h-9 md:w-auto" disabled={pending} onClick={() => start(async () => {
      try {
        if (said(unwrap(await withdrawBillingOffer()), "Offer withdrawn")) router.refresh();
      } catch (err) {
        toast.error("That did not work", { description: shown(err) });
      }
    })}>Withdraw</Button>
  );
}

/** The person offered says yes or no. */
export function AnswerOfferButtons({ organisationId, organisationName }: { organisationId: string; organisationName: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const answer = (accept: boolean) => start(async () => {
    try {
      const a = unwrap(accept ? await acceptBillingOffer(organisationId) : await declineBillingOffer(organisationId));
      if (said(a, accept ? `You now handle billing for ${organisationName}` : "You said no. Nothing changed.")) router.refresh();
    } catch (err) {
      toast.error("That did not work", { description: shown(err) });
    }
  });
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <Button type="button" className="h-11 w-full sm:w-auto" disabled={pending} aria-label={`Accept billing for ${organisationName}`} onClick={() => answer(true)}>Accept</Button>
      <Button type="button" variant="outline" className="h-11 w-full sm:w-auto" disabled={pending} aria-label={`Decline billing for ${organisationName}`} onClick={() => answer(false)}>Decline</Button>
    </div>
  );
}
