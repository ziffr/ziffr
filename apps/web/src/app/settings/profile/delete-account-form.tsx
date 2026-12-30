"use client";
// "Delete your account" on Your profile (spec 0071; GLOSSARY: Deleted person). The page shows the core's plan first: each
// Workspace and what happens to it, what is erased and what stays, and the day. A person who owns a Workspace is told to
// hand it over or delete it first; there is no automatic succession. Then Ziffr emails a code, and typing it confirms.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";
import { appointAdminSuccessor, confirmAccountDeletion, requestAccountDeletion } from "@/app/settings-actions";
import type { AdminSuccessors } from "@ziffr/core/organisation-people";
import type { AccountDeletionPlan } from "@ziffr/core/account-deletion";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** The card: the plan, then the code, then the confirmation. `waiting` is the day an already confirmed deletion runs ("now" when at once). */
export function DeleteAccountForm({ plan, successors, waiting }: { plan: AccountDeletionPlan; successors: AdminSuccessors[]; waiting: string | null }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [done, setDone] = useState<string | null>(waiting);
  const ask = () => start(async () => {
    try { unwrap(await requestAccountDeletion()); setSent(true); toast.success("Code sent", { description: "Check your email." }); } catch (err) { toast.error("No code sent", { description: shown(err) }); }
  });
  const confirm = () => start(async () => {
    try {
      const r = unwrap(await confirmAccountDeletion(code));
      setDone(r.path === "now" ? "now" : day(r.runAt));
    } catch (err) { toast.error("Not confirmed", { description: shown(err) }); }
  });
  return (
    <SettingsSection title="Delete your account" description="Your sign-in and your details. Workspaces are not deleted with it, except those you are alone in.">
      {done ? (
        <p role="status" className="text-sm">{done === "now" ? "Your account is being deleted." : `Your account will be deleted on ${done}. You can keep it until then with Keep my account at the top of any page.`}</p>
      ) : (
        <>
          <ul className="flex flex-col gap-2 text-sm">
            {plan.owned.map((w) => (
              <li key={w.workspaceId}><strong>{w.name}</strong>: you own it. Make another Member an Owner (Transfer ownership, in the Workspace&apos;s members list) or delete the Workspace, then come back.</li>
            ))}
            {plan.leaving.map((w) => (
              <li key={w.workspaceId}><strong>{w.name}</strong>: you leave it{w.shared || w.role === "guest" ? "; it goes on without you" : " and, with nobody else in it, it is deleted"}.</li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">Erased: your name, address, phone number, chat handles, sign-in, keys and connections. Stays: the values, comments and approvals you gave, shown as &ldquo;Deleted person&rdquo;; the audit log keeps your name for 730 days; text that copied your name, such as snapshots and messages already sent.</p>
          {plan.path && <p className="text-sm text-muted-foreground">{plan.path === "later" ? `Because a Workspace is shared, it happens ${plan.waitDays} days after you confirm. Until then everything works and you can keep your account.` : "Nothing of yours is shared, so it happens as soon as you confirm."}</p>}
          {plan.blocked && <p role="alert" className="text-sm text-destructive">{plan.blocked}</p>}
          {successors.map((o) => <NameAnAdmin key={o.organisationId} organisation={o} />)}
          {!plan.blocked && !open && <div><Button type="button" variant="destructive" className="min-h-11" onClick={() => setOpen(true)}>Delete my account</Button></div>}
          {!plan.blocked && open && (!sent ? (
            <div><Button type="button" variant="destructive" className="min-h-11" disabled={pending} onClick={ask}>Email me a code</Button></div>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); confirm(); }} className="flex flex-col gap-3">
              <Field>
                <FieldLabel htmlFor="delete-code">The code from your email</FieldLabel>
                <Input id="delete-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="max-w-40 text-base" />
                <FieldDescription>Six digits, good for 30 minutes.</FieldDescription>
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="destructive" className="min-h-11" disabled={pending || code.length !== 6}>Delete my account</Button>
                <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={ask}>Send a new code</Button>
              </div>
            </form>
          ))}
        </>
      )}
    </SettingsSection>
  );
}

/** The last Organisation Admin picks another, so the Organisation is not left without one. */
function NameAnAdmin({ organisation }: { organisation: AdminSuccessors }) {
  const [pending, start] = useTransition();
  const [person, setPerson] = useState("");
  const id = `admin-successor-${organisation.organisationId}`;
  if (!organisation.people.length) {
    return <p className="text-sm">Nobody else can be an Organisation Admin of {organisation.name} yet. Invite someone to one of its Workspaces; once they have signed in, come back.</p>;
  }
  const add = () => start(async () => {
    try { unwrap(await appointAdminSuccessor(organisation.organisationId, person)); toast.success("Organisation Admin added", { description: `${organisation.name} now has another Admin.` }); } catch (err) { toast.error("Not added", { description: shown(err) }); }
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); add(); }} className="flex flex-col gap-3">
      <Field>
        <FieldLabel htmlFor={id}>New Organisation Admin of {organisation.name}</FieldLabel>
        <NativeSelect id={id} value={person} onChange={(e) => setPerson(e.target.value)} className="w-full min-w-0 max-w-sm text-base">
          <option value="">Choose a person</option>
          {organisation.people.map((p) => <option key={p.personId} value={p.personId}>{p.email ? `${p.name} (${p.email})` : p.name}</option>)}
        </NativeSelect>
        <FieldDescription>They can see who works in the Organisation and manage it. It gives them no access to what is in a Workspace.</FieldDescription>
      </Field>
      <div><Button type="submit" className="min-h-11" disabled={pending || !person}>Make them an Admin</Button></div>
    </form>
  );
}
