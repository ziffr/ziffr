"use client";

// Promotions (spec 0136): a link names the Workspace a Promotion starts from. In any other one nothing is compared, and
// this offers the switch.
import { useTransition } from "react";
import { switchWorkspace } from "@/app/auth-actions";
import { Button } from "@/components/ui/button";
import { told } from "@/lib/action-toast";

/** Switches to the Workspace the link starts from and comes back with the same comparison. */
export function SwitchSource({ source, to, kind, part }: { source: { id: string; name: string }; to?: string; kind?: string; part?: string }) {
  const [pending, start] = useTransition();
  return (
    <div role="alert" className="flex flex-col items-start gap-3 text-sm">
      <p>This link promotes from {source.name}. Switch to it to see the comparison.</p>
      <Button variant="outline" className="max-md:min-h-11" disabled={pending} onClick={() => start(async () => { told(await switchWorkspace(source.id, { to, kind, part })); })}>Switch to {source.name}</Button>
    </div>
  );
}
