"use client";
// A person's own address for sending a value by email (spec 0077, ticket #1554; GLOSSARY: Quick add address): making,
// replacing and removing it. The address is shown once, right after it is made, as Ziffr keeps no copy it could show
// again. The core checks every change.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/confirm-dialog";
import { createQuickAddAddress, removeQuickAddAddress } from "@/app/settings-actions";

/** "Send a value by email": the switch for one's own address. `why` says why none can be made now. */
export function QuickAddAddress({ has, available, why }: { has: boolean; available: boolean; why: string }) {
  const [pending, start] = useTransition();
  const [address, setAddress] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();

  const make = () => start(async () => {
    try { setAddress(unwrap(await createQuickAddAddress()).address); } catch (err) { toast.error("No address made", { description: shown(err) }); }
  });
  const replace = async () => {
    if (await confirm({ title: "Replace your address?", description: "The old address stops working at once, and values still waiting for you to confirm them are dropped.", confirmLabel: "Replace address", destructive: false })) make();
  };
  const remove = async () => {
    if (!(await confirm({ title: "Remove your address?", description: "It stops working at once, and values still waiting for you to confirm them are dropped.", confirmLabel: "Remove address" }))) return;
    start(async () => {
      try { unwrap(await removeQuickAddAddress()); setAddress(null); toast.success("Removed"); } catch (err) { toast.error("Not removed", { description: shown(err) }); }
    });
  };
  const copy = () => { void navigator.clipboard?.writeText(address!).then(() => toast.success("Copied"), () => toast.error("Not copied", { description: "Select it and copy by hand." })); };

  return (
    <section aria-labelledby="by-email-heading" className="mt-8 max-w-xl space-y-3 border-t border-border pt-6">
      <div>
        <h2 id="by-email-heading" className="font-medium">Send a value by email</h2>
        <p className="text-sm text-muted-foreground">Get an address of your own. Write a value such as “Calories 900” in a new email to it, from the address Ziffr has for you. Ziffr answers by email. Sometimes it first sends you a link to confirm.</p>
      </div>
      {address ? (
        <div className="space-y-2 rounded-md border border-border p-3">
          <p className="text-sm font-medium">Your address</p>
          <p className="select-all break-all font-mono text-sm">{address}</p>
          <p className="text-sm text-muted-foreground">Save it in your contacts now: Ziffr shows it only this once. Keep it to yourself.</p>
          <Button type="button" variant="outline" className="max-md:min-h-11" onClick={copy}><Copy aria-hidden /> Copy</Button>
        </div>
      ) : has ? <p className="text-sm">You have an address. If you no longer know it, replace it.</p> : null}
      {why && <p className="text-sm">{why}</p>}
      <div className="flex flex-wrap gap-2">
        {!has && available && <Button type="button" variant="outline" className="max-md:min-h-11" disabled={pending} onClick={make}>Make my address</Button>}
        {has && available && <Button type="button" variant="outline" className="max-md:min-h-11" disabled={pending} onClick={() => void replace()}>Replace address</Button>}
        {has && <Button type="button" variant="outline" className="max-md:min-h-11" disabled={pending} onClick={() => void remove()}>Remove address</Button>}
      </div>
      {dialog}
    </section>
  );
}
