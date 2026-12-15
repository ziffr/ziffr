"use client";
// The two choices for deleting an account (issue #2946; GLOSSARY: Deleted person): "Delete account only" is the one button
// that is on by default; "Delete account and its Workspaces" needs the address, a reason and a ticked box. It holds only what
// the page shows; the core decides and refuses.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { WorkspaceFacts } from "@ziffr/core/account-and-workspaces-deletion";
import { requestAccountDeletion } from "@/app/installation-actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The facts per Workspace, the "hand over first" message and the two buttons. */
export function DeleteWithWorkspaces({ userId, who, email, facts, leave, stays }: { userId: string; who: string; email: string | null; facts: WorkspaceFacts[]; leave: string[]; stays: string | null }) {
  const [typed, setTyped] = useState("");
  const [reason, setReason] = useState("");
  const [checked, setChecked] = useState(false);
  const [nowChecked, setNowChecked] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const others = facts.reduce((n, w) => n + w.people.owner + w.people.admin + w.people.member + w.people.guest - 1, 0);
  const go = (mode: "account_only" | "account_and_workspaces", immediately = false) => start(async () => {
    const r = await requestAccountDeletion(userId, typed, mode, reason, immediately ? nowChecked : checked, immediately, facts.map((w) => w.workspaceId));
    if ("error" in r) { toast.error("Not done", { description: r.error }); return; }
    toast.success(r.message ?? "Requested.");
    router.push(immediately ? "/installation/users" : "/installation/deletions");
  });
  if (!email) return <p className="text-sm">This person has no email address, so they cannot be told and nothing can be requested.</p>;
  return (
    <div className="max-w-3xl space-y-5 text-sm">
      {facts.length ? (
        <section aria-labelledby="goes" className="rounded-[var(--radius-card)] border border-border p-4">
          <h2 id="goes" className="mb-2 font-medium">Workspaces only {who} owns</h2>
          <ul className="space-y-3">
            {facts.map((w) => (
              <li key={w.workspaceId} className="fig">
                <p className="font-medium">{w.name}</p>
                <p className="text-muted-foreground">{plural(w.metrics, "Metric")}, {plural(w.dashboards, "dashboard")}, {plural(w.decks, "deck")}. People: {w.people.owner} Owner, {w.people.admin} Admin, {w.people.member} Member, {w.people.guest} Guest. Shared outside: {plural(w.sharedOutside.viewLinks, "View Link")}, {plural(w.sharedOutside.feeds, "Feed")}, {plural(w.sharedOutside.webhooks, "Webhook")}.</p>
              </li>
            ))}
          </ul>
          <p className="mt-3">Hand a Workspace over to another Owner first if it should stay. Anyone in a Workspace you delete is told at once and can download what they own for seven days.</p>
        </section>
      ) : <p>{who} is the only Owner of no Workspace, so only the account goes.</p>}
      {leave.length > 0 && <p className="text-muted-foreground">{who} also owns {leave.length === 1 ? "a Workspace" : `${leave.length} Workspaces`} with another Owner. {leave.length === 1 ? "It stays" : "They stay"} and {who} just leaves.</p>}
      {stays && <p role="alert" className="rounded-[var(--radius-card)] border border-destructive/60 p-3">{stays} The Workspaces cannot be deleted; Delete account only is still possible once they are handed over.</p>}
      <div className="space-y-2">
        <label className="block"><span className="mb-1 block font-medium">Type {who}&rsquo;s email address to confirm</span>
          <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" inputMode="email" className="min-h-11 text-base" /></label>
        <label className="block"><span className="mb-1 block font-medium">Why (kept with the request while it runs; needed to delete the Workspaces)</span>
          <Input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} autoComplete="off" className="min-h-11 text-base" /></label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" className="min-h-11" disabled={pending || !typed.trim()} onClick={() => go("account_only")}>Delete account only</Button>
      </div>
      <div className="space-y-2 rounded-[var(--radius-card)] border border-destructive/60 p-4">
        <p className="font-medium">Delete now, without the seven days</p>
        <p>For when it cannot wait. {who} is signed out and erased at once{facts.length ? `, with ${plural(facts.length, "Workspace")} and everything in ${facts.length === 1 ? "it" : "them"}` : ""}. Nobody is told beforehand, nobody can keep it, and it cannot be undone. Needs the address and a reason above.</p>
        <label className="flex min-h-11 items-center gap-2"><Checkbox checked={nowChecked} onCheckedChange={(on) => setNowChecked(on === true)} /> I have checked: delete now{facts.length ? ", with the Workspaces" : ""}.</label>
        <Button type="button" variant="destructive" className="min-h-11" disabled={pending || !nowChecked || !typed.trim() || reason.trim().length < 3 || !!stays} onClick={() => go(facts.length ? "account_and_workspaces" : "account_only", true)}>Delete now</Button>
      </div>
      {facts.length > 0 && (
        <div className="space-y-2 rounded-[var(--radius-card)] border border-destructive/60 p-4">
          <p>This deletes {plural(facts.length, "Workspace")}{others > 0 ? ` with ${plural(others, "other person", "other people")}` : ""} in seven days, with everything in them.</p>
          <label className="flex min-h-11 items-center gap-2"><Checkbox checked={checked} onCheckedChange={(on) => setChecked(on === true)} /> I have checked: delete these Workspaces too.</label>
          <Button type="button" variant="destructive" className="min-h-11" disabled={pending || !checked || !typed.trim() || reason.trim().length < 3 || !!stays} onClick={() => go("account_and_workspaces")}>Delete account and its Workspaces</Button>
        </div>
      )}
    </div>
  );
}
