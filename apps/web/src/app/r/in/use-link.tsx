"use client";
// Reads a Recipient's sign-in code from the address's fragment, clears it from the address at once, and signs in (spec 0081).
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { redeemLink } from "../recipient-actions";
import { linkMessage, type LinkFailure } from "./link-messages";

/** Signs in with the fragment's code, then opens the reader; says why the link does not work when it does not. */
export function UseLink() {
  const router = useRouter();
  const [gone, setGone] = useState<LinkFailure | null>(null);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const code = window.location.hash.replace(/^#/, "");
    window.history.replaceState(null, "", "/r/in");
    if (!code) { setGone("gone"); return; }
    redeemLink(code).then((r) => (r.status === "ok" ? router.replace("/r") : setGone(r.status)), () => setGone("gone"));
  }, [router]);
  if (!gone) return <p className="text-base text-muted-foreground" role="status">Signing you in</p>;
  const message = linkMessage(gone);
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-xl font-semibold">{message.title}</h1>
      <p className="text-sm text-muted-foreground">{message.body}</p>
      <a href="/r" className="inline-flex h-12 items-center justify-center rounded-lg border px-4 text-base font-medium">Ask for a new link</a>
    </div>
  );
}
