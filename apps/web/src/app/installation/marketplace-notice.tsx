"use client";
// The notice an Installation Admin sees once (spec 0070; GLOSSARY: Marketplace, Installation Admin): what the
// connection does, and the answer to it. It holds nothing back: until answered the connection stays as it is.
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { noteMarketplaceNotice, setMarketplaceConnection } from "@/app/installation-actions";

/** Shows the connection's words with "Keep it on" and "Turn it off"; where the server decides, only "OK". */
export function MarketplaceNotice({ words, on, waiting, fixed }: { words: string; on: boolean; waiting: boolean; fixed: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const answer = (change: boolean) => start(async () => {
    const r = await (change ? setMarketplaceConnection(!on) : noteMarketplaceNotice());
    if ("error" in r) toast.error(r.error);
    else router.refresh();
  });
  return (
    <section aria-labelledby="marketplace-notice" className="space-y-3 rounded-[var(--radius-card)] border border-input p-3">
      <h2 id="marketplace-notice" className="text-lg font-medium">Connection to the Marketplace: {waiting ? "on once set-up is finished" : on ? "on" : "off"}</h2>
      <p>{words}</p>
      {fixed && <p className="text-muted-foreground">This server&apos;s <code className="break-words">ZIFFR_MARKETPLACE</code> setting decides it.</p>}
      <div className="flex flex-wrap gap-2">
        <Button className="h-11 sm:h-9" disabled={pending} onClick={() => answer(false)}>{fixed ? "OK" : on ? "Keep it on" : "Keep it off"}</Button>
        {!fixed && <Button variant="outline" className="h-11 sm:h-9" disabled={pending} onClick={() => answer(true)}>{on ? "Turn it off" : "Turn it on"}</Button>}
      </div>
    </section>
  );
}
