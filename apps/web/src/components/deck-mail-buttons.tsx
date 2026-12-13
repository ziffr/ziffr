"use client";
// Send and Decline for a Deck Mail, and Remove for an Approved Address (GLOSSARY: Deck Mail). Sending is the person's own
// press here, in Ziffr; the core checks again what they may see. The tick is off until they set it.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Send, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { shown, unwrap } from "@/lib/action-error";
import { declineMail, pressSend, removeAddress } from "@/app/deck-mail-actions";

function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = (f: () => Promise<unknown>) => start(async () => {
    setError(null);
    try { setResult((unwrap(await f()) as { message: string }).message); router.refresh(); } catch (e) { setError(shown(e)); router.refresh(); }
  });
  return { pending, result, error, run };
}

/** The two choices with the tick, then what happened. `closed` says why there is nothing to choose any more. */
export function DeckMailButtons({ id, approved, closed }: { id: number; approved: boolean; closed: string | null }) {
  const [approve, setApprove] = useState(false);
  const { pending, result, error, run } = useAction();
  if (result) return <p role="status" className="text-sm">{result}</p>;
  // A send that failed closes the mail; why it failed is kept on the screen.
  if (closed) return error ? <p role="alert" className="text-sm text-destructive">{error}</p> : <p className="text-sm text-muted-foreground">{closed}</p>;
  return (
    <div className="space-y-3">
      {!approved && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <Checkbox className="size-5 shrink-0" checked={approve} onCheckedChange={(on) => setApprove(on === true)} />
          <span>Next time, a spoken yes is enough for this address</span>
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        <Button className="max-sm:h-11" disabled={pending} onClick={() => run(() => pressSend(id, approve))}><Send aria-hidden /> {pending ? "Sending" : "Send"}</Button>
        <Button className="max-sm:h-11" variant="outline" disabled={pending} onClick={() => run(() => declineMail(id))}><X aria-hidden /> Decline</Button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

/** Takes one address off the approved list. */
export function RemoveAddressButton({ id, address }: { id: number; address: string }) {
  const { pending, error, run } = useAction();
  return (
    <div className="shrink-0">
      <Button variant="outline" size="sm" className="max-sm:h-11" disabled={pending} aria-label={`Remove ${address}`} onClick={() => run(() => removeAddress(id))}><Trash2 aria-hidden /> Remove</Button>
      {error && <p role="alert" className="mt-1 text-sm text-destructive">{error}</p>}
    </div>
  );
}
