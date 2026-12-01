"use client";
// Access Keys (GLOSSARY: Access Key) in the workspace settings (spec 0006): a person's own keys, and for Owners every key of the workspace.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createKey, revokeKey } from "@/app/key-actions";
import type { AccessKeyInfo } from "@ziffr/core/access-keys";
import type { AccessLogEntry } from "@ziffr/core/access-log";
import { RecentCalls } from "@/components/recent-calls";
import { can, CREATING_SCOPES, type Scope, type WorkspaceRoleName } from "@ziffr/core/actor";
import { formatDate } from "@ziffr/core/format";

const SCOPE_LABEL: Record<Scope, string> = { "metrics:read": "Read metrics", "values:submit": "Submit values", "metrics:write": "Create metrics", "metrics:edit": "Change metrics", "dashboards:read": "Read dashboards", "dashboards:write": "Build dashboards", "alerts:write": "Manage alerts", "actions:read": "Read questions and tasks", "actions:write": "Answer questions and tasks", "values:approve": "Approve values", "view-links:write": "Manage View Links", "usage:read": "Read usage figures", "workflows:write": "Build workflows", "workflows:people": "Name who approves and who is told", "shares:write": "Share and answer access requests", "groups:write": "Manage groups", "people:write": "Invite and remove people", "shares:propose": "Propose sharing" };
/** What a scope covers, where its label alone does not say. */
const SCOPE_HINT: Partial<Record<Scope, string>> = { "metrics:edit": "targets, Target Series, Projections, the Unusual Value check, how values come in and who sends them, for the Metrics you own or edit", "values:approve": "approve a value or send it back, as you: only for programs, never for an assistant, and never for your own values", "usage:read": "read counts of how your Workspace is used (views, values by Source, what goes unused), never a name or a value: only for Owners and Admins, only for programs, never for an assistant", "view-links:write": "make, list and revoke View Links to your dashboards, which publish data outside the workspace: only for programs, never for an assistant", "workflows:people": "choose the Approvers of a Workflow and who a Tell step tells: only for programs, never for an assistant; needs Build workflows" };
/** The scopes only a program's own key may hold (ticket #434) need a role with the matching right, as the core checks. */
const ROLE_SCOPE: Partial<Record<Scope, "share" | "manage-groups" | "manage-members">> = { "shares:write": "share", "groups:write": "manage-groups", "people:write": "manage-members" };
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);


/** The keys the viewer may see with their recent calls (the Access Log), a form to make one, and the new secret once.
 * Admins see every key but may revoke only their own; Owners may revoke any (the core checks this again). */
export function AccessKeys({ keys, logs, people, viewer, isOwner, canCreate, canReadUsage, role }: { keys: AccessKeyInfo[]; logs: Record<number, AccessLogEntry[]>; people: Record<string, string>; viewer: string; isOwner: boolean; canCreate: boolean; canReadUsage: boolean; role: WorkspaceRoleName }) {
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<Scope[]>(["metrics:read"]);
  const [expires, setExpires] = useState(inDays(90));
  const [secret, setSecret] = useState<string | null>(null);
  const run = (f: () => Promise<unknown>, ok?: string) => start(async () => { try { unwrap(await f()); if (ok) toast.success(ok); } catch (err) { toast.error("Not done", { description: shown(err) }); } });
  return (
    <section aria-labelledby="keys-heading" className="space-y-3 border-t border-border pt-6">
      <div>
        <h2 id="keys-heading" className="font-medium">Access Keys</h2>
        <p className="text-sm text-muted-foreground">For programs and assistants that read metrics, submit values, create or change metrics or build dashboards for you, in this workspace only, through the end of the day you pick (UTC). A key sees no more than you do.</p>
      </div>
      {keys.length > 0 && (
        <ul className="divide-y divide-border rounded-[var(--radius-card)] border border-border text-sm">
          {keys.map((k) => (
            <li key={k.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2">
              <span className="font-medium break-words">{k.name}</span>
              {/* A connected assistant (spec 0023): its name is what it called itself; revoking it disconnects it. */}
              {k.kind === "assistant" && <span className="rounded-full border border-border px-2 text-xs text-muted-foreground">Connected assistant</span>}
              <span className="text-muted-foreground">{k.scopes.map((s) => SCOPE_LABEL[s as Scope] ?? s).join(", ")}</span>
              <span className="text-muted-foreground">{k.revoked ? "revoked" : `until ${formatDate(k.expires_on)}`}</span>
              {k.created_by !== viewer && <span className="text-muted-foreground">by {people[k.created_by] ?? "someone"}</span>}
              {!k.revoked && (isOwner || k.created_by === viewer) && (
                <button type="button" aria-label={`Revoke ${k.name}`} disabled={pending} onClick={() => run(() => revokeKey(k.id), k.kind === "assistant" ? "Assistant disconnected" : "Key revoked")} className="ml-auto flex size-8 items-center justify-center rounded-[var(--radius-control)] text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"><Trash2 aria-hidden className="size-3.5" /></button>
              )}
              <RecentCalls calls={logs[k.id]} />
            </li>
          ))}
        </ul>
      )}
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); run(async () => { setSecret(unwrap(await createKey({ name, scopes, expiresOn: expires }))); setName(""); }, "Key created"); }}>
        <label className="text-xs text-muted-foreground">Name<Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Shop export" className="mt-1 w-48" /></label>
        {/* A key may create Metrics or build dashboards only if its creator may (Guests may not); the core refuses it too. */}
        {(Object.keys(SCOPE_LABEL) as Scope[]).filter((s) => (canCreate || !CREATING_SCOPES.includes(s)) && (canReadUsage || s !== "usage:read") && (!ROLE_SCOPE[s] || can({ personId: "", workspaceId: "", role }, ROLE_SCOPE[s]!))).map((s) => (
          <label key={s} className="flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={scopes.includes(s)} onChange={(e) => setScopes(e.target.checked ? [...scopes, s] : scopes.filter((x) => x !== s))} className="size-4 accent-[var(--foreground)]" />
            {SCOPE_LABEL[s]}
          </label>
        ))}
        <label className="text-xs text-muted-foreground">Until<Input type="date" value={expires} min={inDays(1)} max={inDays(365)} onChange={(e) => setExpires(e.target.value)} className="mt-1" /></label>
        <Button type="submit" variant="outline" disabled={pending || !scopes.length}>Create key</Button>
      </form>
      {/* Below the row of boxes, not inside it, so the row stays one short line per box. */}
      {canCreate && <p className="text-xs text-muted-foreground">{SCOPE_LABEL["metrics:edit"]}: {SCOPE_HINT["metrics:edit"]}.</p>}
      <p className="text-xs text-muted-foreground">{SCOPE_LABEL["values:approve"]}: {SCOPE_HINT["values:approve"]}.</p>
      {canCreate && <p className="text-xs text-muted-foreground">{SCOPE_LABEL["view-links:write"]}: {SCOPE_HINT["view-links:write"]}.</p>}
      {canReadUsage && <p className="text-xs text-muted-foreground">{SCOPE_LABEL["usage:read"]}: {SCOPE_HINT["usage:read"]}.</p>}
      {canCreate && <p className="text-xs text-muted-foreground">{SCOPE_LABEL["workflows:people"]}: {SCOPE_HINT["workflows:people"]}.</p>}
      {secret && (
        <p className="text-sm">Copy it now; it is not shown again: <input readOnly value={secret} onFocus={(e) => e.target.select()} aria-label="New access key" className="h-9 w-full max-w-xl rounded-[var(--radius-control)] border border-input bg-card px-2 font-mono text-sm" /></p>
      )}
    </section>
  );
}
