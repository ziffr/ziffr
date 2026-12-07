"use client";
// Billing in Workspace settings (spec 0081; GLOSSARY: Billing Owner, Owner, Feature Access): for Owners, who pays for the
// Workspace's features, an open offer, and the ways billing moves, always by consent. Only Owners are shown it.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { SettingsSection } from "@/components/page-templates";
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
  return (
    <SettingsSection id="billing" className="scroll-mt-20" title="Billing" description="The Billing Owner is the Owner whose account pays for this Workspace's features. Only they change the plan. It moves only when the Owner who gets it accepts.">
      <p className="text-sm">
        {billingOwner ? <>Billing Owner: <span className="font-medium">{mine ? "you" : billingOwner.name}</span>.</> : "This Workspace has no Billing Owner. Features that need a plan are off until an Owner takes billing over."}
      </p>
      {pending && (
        <p className="text-sm">{offeredToMe ? "Billing is offered to you." : <>Billing is offered to <span className="font-medium">{pending.name}</span>, who has not answered yet.</>}</p>
      )}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {offeredToMe && (
          <>
            <Button size="sm" disabled={busy} onClick={() => run(acceptBillingOffer, "You are the Billing Owner")}>Accept billing</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => run(declineBillingOffer, "Offer declined")}>Decline</Button>
          </>
        )}
        {!billingOwner && !offeredToMe && <Button size="sm" disabled={busy} onClick={() => run(takeOverBilling, "You are the Billing Owner")}>Take over billing</Button>}
        {(mine || !billingOwner) && pending && !offeredToMe && <Button size="sm" variant="outline" disabled={busy} onClick={() => run(withdrawBillingOffer, "Offer withdrawn")}>Withdraw the offer</Button>}
      </div>
      {(mine || !billingOwner) && others.length > 0 && (
        <div className="flex flex-wrap items-end gap-2 pt-2">
          <label className="grid gap-1 text-sm" htmlFor="billing-offer">
            Offer billing to another Owner
            <NativeSelect id="billing-offer" value={to} onChange={(e) => setTo(e.target.value)} className="w-full min-w-48">{others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</NativeSelect>
          </label>
          <Button size="sm" variant="outline" disabled={busy || !to} onClick={() => run(() => offerBillingTo(to), "Offer sent")}>Offer billing</Button>
        </div>
      )}
    </SettingsSection>
  );
}
