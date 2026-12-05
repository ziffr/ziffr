"use client";
// "Sign out everywhere" for the Installation Admin themself (spec 0084 ticket B2b; GLOSSARY: Admin Address): ends their sessions
// on the app's address and the Admin Address alike. It sends only the request; the core checks who asks and which account is theirs.
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { signOutEverywhere } from "@/app/installation-actions";

/** The section with the button. */
export function SignOutEverywhere() {
  const [pending, start] = useTransition();
  return (
    <section className="mt-8 max-w-xl space-y-2 text-sm">
      <h2 className="font-medium">Sessions</h2>
      <p className="text-muted-foreground">A session here ends after 8 hours, or after 30 minutes without a click. Sign out everywhere ends every session of yours, at the Admin Address and at the app.</p>
      <Button type="button" variant="outline" disabled={pending} onClick={() => start(async () => { const r = await signOutEverywhere(); if (r && "error" in r) toast.error("Not done", { description: r.error }); })}>Sign out everywhere</Button>
    </section>
  );
}
