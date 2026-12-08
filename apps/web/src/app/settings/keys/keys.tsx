"use client";
// Access Keys (GLOSSARY: Access Key) in the workspace settings (spec 0006): a person's own keys, and for Owners every key of the workspace.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Trash2 } from "lucide-react";
import { SettingsSection } from "@/components/page-templates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { createKey, revokeKey } from "@/app/key-actions";
import type { AccessKeyInfo } from "@ziffr/core/access-keys";
import type { AccessLogEntry } from "@ziffr/core/access-log";
import { RecentCalls } from "@/components/recent-calls";
import { can, CREATING_SCOPES, type Scope, type WorkspaceRoleName } from "@ziffr/core/actor";
import { formatDate } from "@ziffr/core/format";

const SCOPE_LABEL: Record<Scope, string> = { "metrics:read": "Read metrics", "values:submit": "Submit values", "metrics:write": "Create metrics", "metrics:edit": "Change metrics", "dashboards:read": "Read dashboards", "dashboards:write": "Build dashboards", "alerts:write": "Manage alerts", "actions:read": "Read questions and tasks", "actions:write": "Answer questions and tasks", "values:approve": "Approve values", "view-links:write": "Manage View Links", "usage:read": "Read usage figures", "workflows:write": "Build workflows", "workflows:people": "Name who approves and who is told", "shares:write": "Share and answer access requests", "groups:write": "Manage groups", "people:write": "Invite and remove people", "tags:write": "Rename and merge Tags", "feeds:write": "Create, rename and delete Feeds", "workflows:run": "Run Workflows now", "shares:propose": "Propose sharing" };
/** What a scope covers, where its label alone does not say. */
const SCOPE_HINT: Partial<Record<Scope, string>> = { "metrics:edit": "targets, Target Series, Projections, the Unusual Value check, how values come in and who sends them, for the Metrics you own or edit", "values:approve": "approve a value or send it back, as you: only for programs, never for an assistant, and never for your own values", "usage:read": "read counts of how your Workspace is used (views, values by Source, what goes unused), never a name or a value: only for Owners and Admins, only for programs, never for an assistant", "view-links:write": "make, list and revoke View Links to your dashboards, which publish data outside the workspace: only for programs, never for an assistant", "workflows:people": "choose the Approvers of a Workflow and who a Tell step tells: only for programs, never for an assistant; needs Build workflows" };
/** The scopes only a program's own key may hold (ticket #434) need a role with the matching right, as the core checks. */
const ROLE_SCOPE: Partial<Record<Scope, "share" | "manage-groups" | "manage-members">> = { "shares:write": "share", "groups:write": "manage-groups", "people:write": "manage-members" };
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);


/** The keys the viewer may see with their recent calls (the Access Log), a form to make one (not for a Guest, who creates nothing), and
 * the new secret once.
 * Admins see every key but may revoke only their own; Owners may revoke any (the core checks this again). */
export function AccessKeys({ keys, logs, people, viewer, isOwner, canCreate, canReadUsage, role }: { keys: AccessKeyInfo[]; logs: Record<number, AccessLogEntry[]>; people: Record<string, string>; viewer: string; isOwner: boolean; canCreate: boolean; canReadUsage: boolean; role: WorkspaceRoleName }) {
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<Scope[]>(["metrics:read"]);
  const [expires, setExpires] = useState(inDays(90));
  const [secret, setSecret] = useState<string | null>(null);
  const run = (f: () => Promise<unknown>, ok?: string) => start(async () => { try { unwrap(await f()); if (ok) toast.success(ok); } catch (err) { toast.error("Not done", { description: shown(err) }); } });
  return (
    <form onSubmit={(e) => { e.preventDefault(); run(async () => { setSecret(unwrap(await createKey({ name, scopes, expiresOn: expires }))); setName(""); }, "Key created"); }}>
      <SettingsSection
        title="Access Keys"
        description={canCreate ? "For programs and assistants that read metrics, submit values, create or change metrics or build dashboards for you, in this workspace only, through the end of the day you pick (UTC). A key sees no more than you do." : "A Guest has no Access Keys. Those listed here no longer work."}
        footer={canCreate ? <Button type="submit" disabled={pending || !scopes.length}>Create key</Button> : undefined}
      >
        {keys.length > 0 && (
          <ul className="divide-y divide-border text-sm">
            {keys.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 first:pt-0">
                <span className="font-medium break-words">{k.name}</span>
                {/* A connected assistant (spec 0023): its name is what it called itself; revoking it disconnects it. */}
                {k.kind === "assistant" && <Badge variant="outline">Connected assistant</Badge>}
                <span className="text-muted-foreground">{k.scopes.map((s) => SCOPE_LABEL[s as Scope] ?? s).join(", ")}</span>
                <span className="text-muted-foreground">{k.revoked ? "revoked" : `until ${formatDate(k.expires_on)}`}</span>
                {k.created_by !== viewer && <span className="text-muted-foreground">by {people[k.created_by] ?? "someone"}</span>}
                {!k.revoked && (isOwner || k.created_by === viewer) && (
                  <Button type="button" variant="ghost" size="icon" className="ml-auto text-muted-foreground max-md:size-11" aria-label={`Revoke ${k.name}`} disabled={pending} onClick={() => run(() => revokeKey(k.id), k.kind === "assistant" ? "Assistant disconnected" : "Key revoked")}><Trash2 aria-hidden /></Button>
                )}
                <RecentCalls calls={logs[k.id]} />
              </li>
            ))}
          </ul>
        )}
        {canCreate && <>
        <Field>
          <FieldLabel htmlFor="new-key-name">Name</FieldLabel>
          <Input id="new-key-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Shop export" />
        </Field>
        {/* A key may create Metrics or build dashboards only if its creator may (Guests may not); the core refuses it too. */}
        <FieldSet className="gap-1">
          <FieldLegend variant="label">What it may do</FieldLegend>
          <div className="flex flex-wrap gap-x-5">
            {(Object.keys(SCOPE_LABEL) as Scope[]).filter((s) => (canCreate || !CREATING_SCOPES.includes(s)) && (canReadUsage || (s !== "usage:read" && s !== "tags:write" && s !== "feeds:write" && s !== "workflows:run")) && (!ROLE_SCOPE[s] || can({ personId: "", workspaceId: "", role }, ROLE_SCOPE[s]!))).map((s) => (
              <label key={s} className="flex min-h-11 items-center gap-2 text-sm">
                <Checkbox checked={scopes.includes(s)} onCheckedChange={(v) => setScopes(v ? [...scopes, s] : scopes.filter((x) => x !== s))} />
                {SCOPE_LABEL[s]}
              </label>
            ))}
          </div>
        </FieldSet>
        <Field>
          <FieldLabel htmlFor="new-key-until">Until</FieldLabel>
          <Input id="new-key-until" type="date" value={expires} min={inDays(1)} max={inDays(365)} onChange={(e) => setExpires(e.target.value)} />
        </Field>
        {/* Below the row of boxes, not inside it, so the row stays one short line per box. */}
        {canCreate && <FieldDescription>{SCOPE_LABEL["metrics:edit"]}: {SCOPE_HINT["metrics:edit"]}.</FieldDescription>}
        <FieldDescription>{SCOPE_LABEL["values:approve"]}: {SCOPE_HINT["values:approve"]}.</FieldDescription>
        {canCreate && <FieldDescription>{SCOPE_LABEL["view-links:write"]}: {SCOPE_HINT["view-links:write"]}.</FieldDescription>}
        {canReadUsage && <FieldDescription>{SCOPE_LABEL["usage:read"]}: {SCOPE_HINT["usage:read"]}.</FieldDescription>}
        {canCreate && <FieldDescription>{SCOPE_LABEL["workflows:people"]}: {SCOPE_HINT["workflows:people"]}.</FieldDescription>}
        <FieldDescription>Give a key only what its program needs, one key per program. Keep it secret, and revoke it if in doubt.</FieldDescription>
        {secret && (
          <Field>
            <FieldLabel htmlFor="new-key-secret">Copy it now; it is not shown again</FieldLabel>
            <Input id="new-key-secret" readOnly value={secret} onFocus={(e) => e.target.select()} aria-label="New access key" className="font-mono" />
          </Field>
        )}
        </>}
      </SettingsSection>
    </form>
  );
}
