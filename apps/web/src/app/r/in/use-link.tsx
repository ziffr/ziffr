"use client";
// Reads a Recipient's sign-in code from the address's fragment, clears it from the address at once, and signs in (spec 0081).
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { redeemLink } from "../recipient-actions";

/** Signs in with the fragment's code, then opens the reader; says only that the link does not work when it does not. */
export function UseLink() {
  const router = useRouter();
  const [gone, setGone] = useState(false);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const code = window.location.hash.replace(/^#/, "");
    window.history.replaceState(null, "", "/r/in");
    if (!code) { setGone(true); return; }
    redeemLink(code).then((r) => (r.status === "ok" ? router.replace("/r") : setGone(true)), () => setGone(true));
  }, [router]);
  if (!gone) return <p className="text-base text-muted-foreground" role="status">Signing you in</p>;
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-xl font-semibold">This link no longer works</h1>
      <p className="text-sm text-muted-foreground">Links work once, for 30 minutes, in the browser that asked for them. Ask for a new one.</p>
      <a href="/r" className="inline-flex h-12 items-center justify-center rounded-lg border px-4 text-base font-medium">Ask for a new link</a>
    </div>
  );
}
