"use client";
// Paste values opened by a link for another Workspace (spec 0146; GLOSSARY: Workspace): ask before switching, so
// numbers never go to the Workspace that happened to be open.
import Link from "next/link";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { switchWorkspace } from "@/app/auth-actions";
import { isActionError } from "@/lib/action-error";
import { PHONE_BUTTON, PHONE_LINK_BUTTON } from "@/app/setup/phone";

/** The question before switching; `to` is null when the person is not in the link's Workspace. */
export function SwitchFirst({ to }: { to: { id: string; name: string } | null }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <PageHeader title="Add your numbers" sub={to ? `This link is for ${to.name}. You are in another Workspace right now.` : "This link is for a Workspace you are not in. Check that you signed in with the address the email went to."} />
      {to ? (
        <Button className={PHONE_BUTTON} disabled={pending} onClick={() => start(async () => { const r = await switchWorkspace(to.id, undefined, "paste-values"); if (isActionError(r)) setError(r.error); })}>Switch to {to.name}</Button>
      ) : (
        <Link className={PHONE_LINK_BUTTON} href="/paste-values">Add numbers where you are</Link>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </>
  );
}
