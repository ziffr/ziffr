"use client";
// The paused person's own deletion: what happens to each Workspace, a code by email, typing it (GLOSSARY: Deleted person).
import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import type { AccountDeletionPlan } from "@ziffr/core/account-deletion";
import { shown, unwrap } from "@/lib/action-error";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { confirmDeletion, sendDeletionCode } from "../actions";

/** The plan, then the code. A Workspace they own cannot be handed over while paused, and the words say so. */
export function PausedDeleteForm({ plan }: { plan: AccountDeletionPlan }) {
  const [pending, start] = useTransition();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [done, setDone] = useState(false);
  const ask = () => start(async () => {
    try { unwrap(await sendDeletionCode()); setSent(true); toast.success("Code sent", { description: "Check your email." }); } catch (err) { toast.error("No code sent", { description: shown(err) }); }
  });
  const confirm = () => start(async () => {
    try { unwrap(await confirmDeletion(code)); setDone(true); } catch (err) { toast.error("Not confirmed", { description: shown(err) }); }
  });
  if (done) return <p role="status" className="text-sm">Confirmed. We have emailed you the day. <Link href="/paused" className="underline">Back</Link></p>;
  return (
    <div className="space-y-4 text-sm">
      <p>This deletes your sign-in and your details. Numbers you entered stay with their Workspace, without your name.</p>
      {plan.leaving.length > 0 && (
        <ul className="space-y-2">
          {plan.leaving.map((w) => <li key={w.workspaceId}><strong>{w.name}</strong>: you leave it{w.shared || w.role === "guest" ? "; it goes on without you" : " and, with nobody else in it, it is deleted"}.</li>)}
        </ul>
      )}
      {plan.blocked ? (
        <>
          <p role="status">{plan.blocked}</p>
          {plan.owned.length > 0 && <p>You own {plan.owned.map((w) => w.name).join(", ")}. While your access is paused you cannot change that yourself: ask the people named on the page before this one.</p>}
        </>
      ) : !sent ? (
        <Button type="button" variant="destructive" className="min-h-11" disabled={pending} onClick={ask}>Email me a code</Button>
      ) : (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); confirm(); }}>
          <Field>
            <FieldLabel htmlFor="paused-delete-code">Code from the email</FieldLabel>
            <Input id="paused-delete-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="min-h-11 text-base" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
            <FieldDescription>It works for 30 minutes.</FieldDescription>
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="destructive" className="min-h-11" disabled={pending || code.length !== 6}>Delete my account</Button>
            <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={ask}>Send a new code</Button>
          </div>
        </form>
      )}
    </div>
  );
}
