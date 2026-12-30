"use client";
// "Move to another Organisation" in the Workspace settings (GLOSSARY: Workspace Transfer; spec 0114). Shown to the signed-in Owner
// only, where the screens are on. It says in plain words what changes; the core decides.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { shown, unwrap } from "@/lib/action-error";
import { dayWords } from "@ziffr/core/retention-words";
import { offerTransfer, withdrawTransfer } from "./transfer-actions";

/** The offer form, or the waiting offer with a way to take it back. */
export function WorkspaceTransferForm({ waiting }: { waiting: { email: string; expiresAt: string } | null }) {
  const [pending, start] = useTransition();
  const [email, setEmail] = useState("");
  const run = (what: () => Promise<unknown>, done: string) => start(async () => {
    try {
      await what();
      toast.success(done);
      setEmail("");
    } catch (err) {
      toast.error("That did not work", { description: shown(err) });
    }
  });
  return (
    <form onSubmit={(e) => {
      e.preventDefault();
      if (!waiting) run(async () => unwrap(await offerTransfer(email)), "Offered. If the address is an Admin's, they can now answer.");
    }}>
      <SettingsSection
        title="Move to another Organisation"
        description="For when your company takes this Workspace over. You offer it here; an Admin of the other Organisation says yes or no."
        footer={waiting
          ? <Button type="button" variant="outline" className="h-11 md:h-9" disabled={pending} onClick={() => run(async () => unwrap(await withdrawTransfer()), "Offer withdrawn")}>Withdraw the offer</Button>
          : <Button type="submit" className="h-11 md:h-9" disabled={pending || !email.trim()}>Offer the Workspace</Button>}
      >
        <ul className="list-disc pl-5 text-sm text-muted-foreground">
          <li>Everything in the Workspace stays: Metrics, values, people, roles, Feeds, Connections and keys. The plan and billing stay too.</li>
          <li>The other Organisation&apos;s rules then apply: whom it blocks or removes, and how many people and Workspaces it may have.</li>
          <li>Its Admins see the Workspace&apos;s name, its people with their roles, and counts. Never your numbers.</li>
          <li>To move back, do the same two steps the other way round.</li>
        </ul>
        {waiting
          ? <p className="break-words text-sm">Waiting for <span className="font-medium">{waiting.email}</span> until {dayWords(waiting.expiresAt.slice(0, 10))}.</p>
          : (
            <Field>
              <FieldLabel htmlFor="transfer-email">Email address of an Admin of the other Organisation</FieldLabel>
              <Input id="transfer-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={320} className="h-11 text-base md:h-9 md:text-sm" />
            </Field>
          )}
      </SettingsSection>
    </form>
  );
}
