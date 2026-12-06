"use client";
// Asks the server again every 2 seconds for 60 seconds, then stops and shows the words for "still not here". It only
// refreshes the page, which reads the Size again on the server; nothing it holds decides access.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ACTIVATING_GIVE_UP_MS, ACTIVATING_POLL_MS, type ActivatingWords } from "@ziffr/core/activating-words";

/** The words and, once the Size is there, a link on to the Workspaces. */
export function ActivatingPoller({ done, waiting, gaveUp }: { done: boolean; waiting: ActivatingWords; gaveUp: ActivatingWords }) {
  const router = useRouter();
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (done) return;
    const started = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - started >= ACTIVATING_GIVE_UP_MS) { setExpired(true); clearInterval(timer); return; }
      router.refresh();
    }, ACTIVATING_POLL_MS);
    return () => clearInterval(timer);
  }, [done, router]);
  const words = done ? waiting : expired ? gaveUp : waiting;
  return (
    <div className="flex flex-col gap-3 text-sm" role="status" aria-live="polite">
      {expired && !done && <p className="text-base font-medium">{gaveUp.headline}</p>}
      {words.lines.map((l) => <p key={l}>{l}</p>)}
      {done && words.showLink && <Link href="/" className="inline-flex min-h-11 items-center underline underline-offset-4">Go to your Workspaces</Link>}
    </div>
  );
}
