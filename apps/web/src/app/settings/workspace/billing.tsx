"use client";
// Billing on the Plan and billing page (spec 0081; GLOSSARY: Billing Owner, Owner, Feature Access): for Owners, who pays for the
// Workspace's features, an open offer, and the ways billing moves, always by consent. Only Owners are shown it.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { acceptBillingOffer, declineBillingOffer, offerBillingTo, takeOverBilling, withdrawBillingOffer } from "./billing-actions";

type Person = { id: string; name: string };

/** The Billing Owner, any open offer and the buttons that fit who is looking. */
export function BillingSection({ me, billingOwner, pending, owners }: { me: string; billingOwner: Person | null; pending: Person | null; owners: Person[] }) {
  const [busy, start] = useTransition();
  const others = owners.filter((o) => o.id !== me);
  const [to, setTo] = useState(others[0]?.id ?? "");
  const run = (work: () => Promise<unknown>, done: string) => start(async () => {
    try { unwrap(await work()); toast.success(done); } catch (err) { toast.error("Not saved", { description: shown(err) }); }
  });
  const mine = billingOwner?.id === me;
  const offeredToMe = pending?.id === me;
  const [handing, setHanding] = useState(false);
  const mayOffer = (mine || !billingOwner) && others.length > 0;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <p className="text-sm">
          {billingOwner ? <>Billing Owner: <span className="font-medium">{mine ? "you" : billingOwner.name}</span>.</> : "This Workspace has no Billing Owner. Features that need a plan are off until an Owner takes billing over."}
        </p>
        {mayOffer && <Button variant="link" className="min-h-11 px-0 text-foreground underline md:min-h-8" aria-expanded={handing} onClick={() => setHanding(!handing)}>Hand over billing</Button>}
      </div>
      {mine && <p className="text-sm text-muted-foreground">If you took billing over with a paid plan running, open <span className="font-medium">Billing and invoices</span> on Plan and billing once: invoices then come to you, and you can change the card there.</p>}
      {pending && (
        <p className="text-sm">{offeredToMe ? "Billing is offered to you." : <>Billing is offered to <span className="font-medium">{pending.name}</span>, who has not answered yet.</>}</p>
      )}
      <div className="flex flex-wrap items-center gap-2 empty:hidden">
        {offeredToMe && (
          <>
            <Button size="sm" disabled={busy} onClick={() => run(acceptBillingOffer, "You are the Billing Owner")}>Accept billing</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => run(declineBillingOffer, "Offer declined")}>Decline</Button>
          </>
        )}
        {!billingOwner && !offeredToMe && <Button size="sm" disabled={busy} onClick={() => run(takeOverBilling, "You are the Billing Owner")}>Take over billing</Button>}
        {(mine || !billingOwner) && pending && !offeredToMe && <Button size="sm" variant="outline" disabled={busy} onClick={() => run(withdrawBillingOffer, "Offer withdrawn")}>Withdraw the offer</Button>}
      </div>
      {mayOffer && handing && (
        <div className="flex flex-wrap items-end gap-2 pt-2">
          <label className="grid gap-1 text-sm" htmlFor="billing-offer">
            Offer billing to another Owner (it moves when they accept)
            <NativeSelect id="billing-offer" value={to} onChange={(e) => setTo(e.target.value)} className="w-full min-w-48">{others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</NativeSelect>
          </label>
          <Button size="sm" variant="outline" disabled={busy || !to} onClick={() => run(() => offerBillingTo(to), "Offer sent")}>Offer billing</Button>
        </div>
      )}
    </div>
  );
}
