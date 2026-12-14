"use client";

// An Invitation (GLOSSARY: Invitation) opened by someone signed in with another address: says so and offers the way
// out. Only the two addresses are shown, never anything of the invited Workspace. `fresh` (the account was made by this
// sign-in and is empty) is the server's answer; the deletion asks it again.
import Link from "next/link";
import { useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { deleteNewAccount, signInAsInvited } from "@/app/auth-actions";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { AuthHeading, AuthShell } from "@/components/auth-shell";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Full width, and a long address wraps instead of pushing the page sideways. */
const WIDE = "h-auto min-h-11 w-full whitespace-normal py-2 text-center [overflow-wrap:anywhere]";

/** The screen for another address: the way to the invited one, and for a new account whether to keep it. */
export function WrongAddress({ token, invited, signedInAs, fresh, kept }: { token: string; invited: string; signedInAs: string; fresh: boolean; kept: boolean }) {
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (action: () => Promise<unknown>) => start(async () => {
    try {
      const result = await action();
      if (isActionError(result)) setError(result.error);
    } catch (e) {
      unstable_rethrow(e);
      setError(UNEXPECTED);
    }
  });
  const signInAs = <Button size="lg" className={WIDE} disabled={busy} onClick={() => run(() => signInAsInvited(token))}>Sign in as {invited}</Button>;
  return (
    <AuthShell>
      <div className="[overflow-wrap:anywhere]">
        {kept ? (
          <AuthHeading title="Your account is ready">
            You are signed in as {signedInAs}. You have not joined the invited Workspace, and the invitation stays open for {invited}.
          </AuthHeading>
        ) : (
          <AuthHeading title="This invitation is for another address">
            This invitation is for {invited}. You are signed in as {signedInAs}. Only {invited} can accept it.
          </AuthHeading>
        )}
      </div>
      {kept && <p className="mb-4 text-sm [overflow-wrap:anywhere]">To join, sign in as {invited}, or ask whoever invited you to invite {signedInAs}.</p>}
      <div className="space-y-3">
        {signInAs}
        {!fresh && <Link href="/" className={cn(buttonVariants({ variant: "outline", size: "lg" }), WIDE)}>Back to Ziffr</Link>}
      </div>
      {fresh && !kept && (
        <div className="mt-8 border-t border-border pt-6">
          <p className="mb-4 text-sm [overflow-wrap:anywhere]">Create an account for {signedInAs} anyway? This will not add you to the invited Workspace.</p>
          <div className="space-y-3">
            <Link href={`/invite/${token}?kept=1`} className={cn(buttonVariants({ variant: "outline", size: "lg" }), WIDE)}>Yes, keep this account</Link>
            <Button variant="outline" size="lg" className={WIDE} disabled={busy} onClick={() => run(() => deleteNewAccount())}>No, delete it and sign out</Button>
          </div>
        </div>
      )}
      {kept && (
        <div className="mt-8 border-t border-border pt-6 text-sm">
          <p>You can also set up a Workspace of your own. It is separate from the one you were invited to.</p>
          <Link href="/welcome" className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">Make a Workspace of your own</Link>
        </div>
      )}
      {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
    </AuthShell>
  );
}
