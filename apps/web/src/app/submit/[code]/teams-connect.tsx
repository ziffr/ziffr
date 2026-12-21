"use client";
// Microsoft Teams on a personal form page (spec 0076, ticket #1509; GLOSSARY: Contact, Connection): the Contact whose
// form it is makes a one-time code, sends it to the Ziffr app from their own account, and confirms by an email Ziffr
// sends to the address it keeps for them. Where no such email can go, the page says why and who can help instead. A
// form cannot disconnect: removing the app in Teams does.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { teamsFormLinkStart } from "@/app/connector-actions";

/** Link a Teams account for the person whose form `code` is; `help` says why this form cannot start it. */
export function TeamsConnect({ code, linked, help }: { code: string; linked: boolean; help: string | null }) {
  const [pending, start] = useTransition();
  const [made, setMade] = useState<{ code: string; minutes: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = (f: () => Promise<void>) => start(async () => { try { setError(null); await f(); } catch (err) { setError(shown(err)); } });
  return (
    <div className="mt-4 rounded-2xl border bg-background p-4 text-sm">
      {linked ? (
        <p>Your Teams account is connected. To disconnect it, remove the Ziffr app in Teams.</p>
      ) : help ? (
        <p>{help}</p>
      ) : made ? (
        <p role="status">Send the Ziffr app in Teams this message within {made.minutes} minutes: <code className="rounded bg-muted px-1.5 py-0.5 break-all select-all">link {made.code}</code> Then confirm in the email Ziffr sends you, with the number the app shows.</p>
      ) : (
        <p className="flex flex-wrap items-center justify-between gap-2">
          <span>Connect your Microsoft Teams account to Ziffr. You confirm it by email.</span>
          <Button size="sm" variant="outline" className="max-sm:h-11" disabled={pending} onClick={() => run(async () => setMade(unwrap(await teamsFormLinkStart(code))))}>Link my Teams account</Button>
        </p>
      )}
      {error && <p role="alert" className="mt-2 text-destructive">{error}</p>}
    </div>
  );
}
