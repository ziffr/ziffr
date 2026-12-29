"use client";
// Confirm, Decline and the one-time code of a Feed Proposal (spec 0142; GLOSSARY: Feed Proposal). The code is held only
// in this page's memory: it goes to the helper on this machine, or the person types it there. It is never stored here.
import { joinedWords } from "@ziffr/core/pack-join-words";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, X } from "lucide-react";
import type { FeedCode } from "@ziffr/core/feed-proposals";
import { Button, buttonVariants } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";
import { cn } from "@/lib/utils";
import { confirmFeed, declineFeed, newFeedCode } from "@/app/feed-proposal-actions";

/** The one-time code, with the way back to the helper and the warning that no assistant gets it. */
export function FeedCodeShown({ code }: { code: FeedCode }) {
  return (
    <div role="status" className="space-y-3 text-sm">
      <p>Confirmed. Hand the code to your stack helper within {code.minutes} minutes. It works once.</p>
      {code.joined && code.joined.length > 0 && <p className="break-words">{joinedWords(code.joined)}</p>}
      <p className="font-semibold">Never give this code to your assistant or paste it into a chat.</p>
      {/* A plain link the person clicks: the helper listens on this machine only, and no script calls it. */}
      {code.redirect && <a href={code.redirect} rel="noreferrer noopener" className={cn(buttonVariants(), "h-auto min-h-11 max-w-full whitespace-normal py-2 text-center")}>Return to the helper on this computer</a>}
      <p>If the helper does not answer, type this code into it:</p>
      <p className="break-all rounded-[var(--radius-card)] border border-dashed border-[var(--border)] p-3 font-mono text-base select-all">{code.code}</p>
    </div>
  );
}

/** The choices for a proposal that is open, or the code and a way to a new one for a confirmed or claimed one. */
export function FeedProposalButtons({ id, status, seen, problem }: { id: number; status: "open" | "confirmed" | "claimed"; seen: string; problem: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [code, setCode] = useState<FeedCode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = (f: () => Promise<unknown>) => start(async () => {
    setError(null);
    try {
      const done = unwrap(await f()) as FeedCode | { declined: true };
      if ("code" in done) setCode(done);
      router.refresh();
    } catch (e) { setError(shown(e)); }
  });
  return (
    <div className="space-y-3">
      {code ? (
        <FeedCodeShown code={code} />
      ) : status === "confirmed" ? (
        <p className="text-sm">You confirmed this. If the code was lost or ran out, ask for a new one; the old one stops working.</p>
      ) : status === "claimed" ? (
        <p className="text-sm">If the helper did not receive the key, revoke that key on the Feed’s page, then ask for a new code.</p>
      ) : problem ? <p role="alert" className="text-sm text-destructive">{problem}</p> : null}
      <div className="flex flex-wrap gap-2">
        {status === "open" && !code && <Button className="min-h-11" disabled={pending || !!problem} onClick={() => run(() => confirmFeed(id, seen))}><Check aria-hidden /> Confirm</Button>}
        {status === "open" && !code && <Button className="min-h-11" variant="outline" disabled={pending} onClick={() => run(() => declineFeed(id))}><X aria-hidden /> Decline</Button>}
        {status !== "open" && <Button className="min-h-11" variant="outline" disabled={pending} onClick={() => run(() => newFeedCode(id))}>New code</Button>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
