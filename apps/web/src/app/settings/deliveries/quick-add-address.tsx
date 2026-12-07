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

/** The "By email" row: the switch for one's own address. `why` says why none can be made now. */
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
    <li className="space-y-2 py-2 text-sm">
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-3">
        <span className="min-w-0"><span className="font-medium">By email</span><span className="block text-muted-foreground">{has ? "You have an address. If you no longer know it, replace it." : "Get an address of your own"}</span></span>
        <span className="flex flex-wrap gap-2">
          {!has && available && <Button type="button" variant="outline" className="max-md:min-h-11" disabled={pending} onClick={make}>Make my address</Button>}
          {has && available && <Button type="button" variant="outline" className="max-md:min-h-11" disabled={pending} onClick={() => void replace()}>Replace address</Button>}
          {has && <Button type="button" variant="outline" className="max-md:min-h-11" disabled={pending} onClick={() => void remove()}>Remove address</Button>}
        </span>
      </div>
      {address && (
        <div className="space-y-2 rounded-[var(--radius-control)] border border-border p-3">
          <p className="font-medium">Your address</p>
          <p className="select-all break-all font-mono">{address}</p>
          <p className="text-muted-foreground">Save it in your contacts now: Ziffr shows it only this once. Keep it to yourself. Write a value such as “Calories 900” in a new email to it, from the address Ziffr has for you. Ziffr answers by email, and sometimes first sends you a link to confirm.</p>
          <Button type="button" variant="outline" className="max-md:min-h-11" onClick={copy}><Copy aria-hidden /> Copy</Button>
        </div>
      )}
      {why && <p>{why}</p>}
      {dialog}
    </li>
  );
}
