"use client";
// GLOSSARY: Content, View Link. The question before making View Links from the Content page (spec 0084, ticket #2083), and the
// addresses afterwards. It says what a View Link gives (read access to anyone with the address) before anything is made; the
// core makes one live link per item with the defaults of the form on the item and refuses what is not the person's own, in
// one sentence. The addresses come back once, built here from the secret of each link: they are shown and copied, never
// logged or put in a page address.
import { useState, useTransition } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createTickedLinks } from "./actions";

type Item = { kind: string; id: number };
type Made = { name: string; ok: boolean; message: string; address?: string };

/** Confirm sheet, then the list of results: each made link with a Copy button, each failure in plain words. `onDone` says it in the bar. */
export function CreateLinksDialog({ items, names, onClose, onDone }: { items: Item[]; names: Record<string, string>; onClose: () => void; onDone: (done: number, total: number) => void }) {
  const [error, setError] = useState("");
  const [made, setMade] = useState<Made[] | null>(null);
  const [pending, start] = useTransition();
  const n = items.length;
  const copy = (address: string) => navigator.clipboard?.writeText(address).then(() => toast.success("Link copied"), () => toast.message(address));
  const copyAll = () => copy(made!.filter((m) => m.address).map((m) => `${m.name}: ${m.address}`).join("\n"));
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !pending) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{made ? "View Links" : `Make ${n} View ${n === 1 ? "Link" : "Links"}?`}</DialogTitle>
          <DialogDescription>
            {made ? "Anyone with an address can read what it shows, until it ends or you revoke it. Copy them now: they are not shown again here." : "Each link gives anyone who has its address read access to that Dashboard or Deck, with live numbers, for 30 days. You can revoke a link later. Only your own items get a link."}
          </DialogDescription>
        </DialogHeader>
        {made ? (
          <ul className="max-h-72 space-y-2 overflow-y-auto text-sm">
            {made.map((m, i) => (
              <li key={i} className="flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium [overflow-wrap:anywhere]">{m.name}</span>
                  {m.ok ? <span className="block break-all text-xs text-muted-foreground">{m.address}</span> : <span className="block text-xs text-muted-foreground">{m.message}</span>}
                </span>
                {m.ok && <Button type="button" variant="outline" size="sm" className="min-h-11 min-w-11 sm:min-h-9" onClick={() => copy(m.address!)} aria-label={`Copy the link to ${m.name}`}><Copy aria-hidden /> Copy</Button>}
              </li>
            ))}
          </ul>
        ) : error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        <DialogFooter>
          {made ? (
            <>
              {made.some((m) => m.ok) && <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" onClick={copyAll}>Copy all</Button>}
              <Button type="button" className="min-h-11 sm:min-h-9" onClick={onClose}>Done</Button>
            </>
          ) : (
            <>
              <Button type="button" variant="outline" className="min-h-11 sm:min-h-9" disabled={pending} onClick={onClose}>Cancel</Button>
              <Button type="button" className="min-h-11 sm:min-h-9" disabled={pending} onClick={() => start(async () => {
                const r = await createTickedLinks(items);
                if ("error" in r) { setError(r.error); return; }
                setMade(r.results.map((x) => ({ name: names[`${x.kind}:${x.id}`] ?? "", ok: x.ok, message: x.message, address: x.token ? `${window.location.origin}/v/${x.token}` : undefined })));
                onDone(r.done, r.results.length);
              })}>{pending ? "Making…" : `Make ${n} View ${n === 1 ? "Link" : "Links"}`}</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
