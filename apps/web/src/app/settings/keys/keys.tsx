"use client";
// Access Keys (GLOSSARY: Access Key) in the workspace settings (spec 0006): a person's own keys, and for Owners every key of the workspace.
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { shown, unwrap } from "@/lib/action-error";
import { Trash2 } from "lucide-react";
import { SettingsSection } from "@/components/page-templates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { createKey, revokeKey } from "@/app/key-actions";
import type { AccessKeyInfo } from "@ziffr/core/access-keys";
import type { AccessLogEntry } from "@ziffr/core/access-log";
import { RecentCalls } from "@/components/recent-calls";
import type { Scope, WorkspaceRoleName } from "@ziffr/core/actor";
import { formatDate } from "@ziffr/core/format";
import { offeredScopeGroups } from "./scope-groups";
import { SelectAllScopes } from "@/components/select-all-scopes";
import { ALONE } from "@/lib/select-all";

/** What is ticked after a change. A permission in `ALONE` goes with nothing else. */
const toggled = (now: Scope[], s: Scope, on: boolean): Scope[] =>
  !on ? now.filter((x) => x !== s) : ALONE.includes(s) ? [s] : [...now.filter((x) => !ALONE.includes(x)), s];

const SCOPE_LABEL: Record<Scope, string> = { "metrics:read": "Read metrics", "values:submit": "Submit values", "metrics:write": "Create metrics", "metrics:edit": "Change metrics", "dashboards:read": "Read dashboards", "decks:read": "Read decks", "decks:write": "Build and delete decks", "analyses:write": "Save and delete analyses", "decks:send": "Send decks", "dashboards:write": "Build dashboards", "alerts:write": "Manage alerts", "actions:read": "Read questions and tasks", "actions:write": "Answer questions and tasks", "actions:ask": "Ask questions and tasks", "away:write": "Set and clear my Away dates", "values:approve": "Approve values", "view-links:write": "Manage View Links", "usage:read": "Read usage figures", "workflows:write": "Build workflows", "workflows:people": "Name who approves and who is told", "shares:write": "Share and answer access requests", "groups:write": "Manage groups", "people:write": "Invite and remove people", "tags:write": "Rename and merge Tags", "feeds:write": "Create, rename and delete Feeds", "workflows:run": "Run Workflows now", "shares:propose": "Propose sharing", "exports:read": "Fetch a Scheduled Export", "workspaces:create": "Create Workspaces", "people:invite": "Invite people", "shares:confirm": "Share after my yes", "figures:send": "Send figures after my yes", "addresses:new": "Send to new addresses after my yes", "promotions:propose": "Prepare Promotions", "workspace:write": "Change Workspace settings", "kits:offer": "Offer Starter Kits to this Workspace", "feeds:propose": "Propose Feeds" };
/** What a scope covers, where its label alone does not say. */
const SCOPE_HINT: Partial<Record<Scope, string>> = { "decks:write": "Makes and changes decks of yours and can delete one for good. A deck other people can see is changed only with Share and answer access requests too, never by an assistant. Making or reading a deck also needs Read dashboards, Read metrics or Read decks, by what it is made from. A deck made or changed this way is not mailed by a key or assistant until you save it.", "analyses:write": "Saves, changes and deletes your own saved analyses. For Owners and Admins also adds, changes and removes Analysis Recipes, which everyone in the Workspace uses; an assistant only adds one.", "feeds:propose": "Proposes a Feed for you to confirm in Ziffr. It makes nothing and never gives a key. Only for Owners and Admins.", "workspace:write": "Changes the Workspace settings for everyone, as you could on the settings pages. It can also make Hierarchies and add and end their items. Only for Owners and Admins, some settings only for Owners; it stops working when you are no longer one.", "away:write": "Your own dates only. While you are away, what you are asked for goes to your Stand-in.", "actions:ask": "Sends a question or task about a Metric you see to a person who can see it. They are told at once, and a program's or assistant's asks count against lower daily limits.", "decks:send": "Prepares a mail of a deck for you. It is sent when you press Send in Ziffr, or after your spoken yes to an address you approved there. Needs Read decks.", "decks:read": "Slides, numbers and the deck as a PowerPoint or PDF file. The file holds what you may see and can be passed on.", "metrics:edit": "Targets, Target Series, Projections, the Unusual Value check, how values come in and who sends them, for the Metrics you own or edit.", "values:approve": "Approve a value or send it back, as you: only for programs, never for an assistant, and never for your own values.", "usage:read": "Read counts of how your Workspace is used (views, values by Source, what goes unused), never a name or a value: only for Owners and Admins, only for programs, never for an assistant.", "view-links:write": "Make, list and revoke View Links to your dashboards, which publish data outside the workspace: only for programs, never for an assistant.", "exports:read": "Download the files of one Scheduled Export, the one you pick below, and nothing else: ticking it unticks the rest. Only for Owners and Admins, only for programs, never for an assistant.", "workflows:people": "Choose the Approvers of a Workflow and who a Tell step tells: only for programs, never for an assistant; needs Build workflows.", "kits:offer": "For the repository of a Starter Kit: it sends the kit here and reads what became of it, and nothing else; ticking it unticks the rest. An Owner or Admin accepts every offer before anything changes. Only for Owners and Admins, only for programs, never for an assistant." };
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

/** One box with its label and, directly under the label, what it covers. The whole row ticks it. */
function ScopeBox({ scope, checked, onChange }: { scope: Scope; checked: boolean; onChange: (checked: boolean) => void }) {
  const id = useId();
  const hint = SCOPE_HINT[scope];
  return (
    <label className="flex min-h-11 min-w-0 items-start gap-3 py-3 text-sm leading-5">
      {/* Named by the label alone, so the explanation is read as a description, not as part of the name. */}
      <Checkbox className="mt-0.5" checked={checked} onCheckedChange={onChange} aria-labelledby={`${id}-label`} aria-describedby={hint ? `${id}-hint` : undefined} />
      <span className="min-w-0">
        <span id={`${id}-label`} className="block">{SCOPE_LABEL[scope]}</span>
        {hint && <span id={`${id}-hint`} className="mt-0.5 block text-xs leading-normal text-muted-foreground">{hint}</span>}
      </span>
    </label>
  );
}

/** The keys the viewer may see with their recent calls (the Access Log), a form to make one (not for a Guest, who creates nothing), and
 * the new secret once.
 * Admins see every key but may revoke only their own; Owners may revoke any (the core checks this again). */
export function AccessKeys({ keys, logs, people, viewer, isOwner, canCreate, canReadUsage, role, exports = [], title = "Your keys", description }: { exports?: { id: string; name: string }[]; title?: string; description?: string; keys: AccessKeyInfo[]; logs: Record<number, AccessLogEntry[]>; people: Record<string, string>; viewer: string; isOwner: boolean; canCreate: boolean; canReadUsage: boolean; role: WorkspaceRoleName }) {
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<Scope[]>(["metrics:read"]);
  const [expires, setExpires] = useState(inDays(90));
  const [secret, setSecret] = useState<string | null>(null);
  const [exportId, setExportId] = useState("");
  const fetches = scopes.includes("exports:read");
  const groups = offeredScopeGroups({ canCreate, canReadUsage, role }).map((g) => ({ ...g, scopes: g.scopes.filter((s) => (s !== "exports:read" || exports.length > 0)) })).filter((g) => g.scopes.length > 0);
  const offered = groups.flatMap((g) => g.scopes);
  // A permission that goes with nothing else is never ticked by "Select all".
  const together = (list: Scope[]) => list.filter((s) => !ALONE.includes(s));
  const run = (f: () => Promise<unknown>, ok?: string) => start(async () => { try { unwrap(await f()); if (ok) toast.success(ok); } catch (err) { toast.error("Not done", { description: shown(err) }); } });
  return (
    <form onSubmit={(e) => { e.preventDefault(); run(async () => { setSecret(unwrap(await createKey({ name, scopes, expiresOn: expires, exportId: fetches ? exportId : undefined }))); setName(""); }, "Key created"); }}>
      <SettingsSection
        title={title}
        description={description ?? (canCreate ? "An Access Key is a secret that lets a program or an assistant act for you: read metrics, submit values, create or change metrics, or build dashboards. A key sees no more than you do, in this workspace only." : "A Guest has no Access Keys. Those listed here no longer work.")}
        footer={canCreate ? <Button type="submit" disabled={pending || !scopes.length || (fetches && !exportId)}>Create key</Button> : undefined}
      >
        {keys.length === 0 && !canCreate && <p className="text-sm text-muted-foreground">No keys yet.</p>}
        {keys.length > 0 && (
          <ul className="divide-y divide-border text-sm">
            {keys.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 first:pt-0">
                <span className="font-medium break-words">{k.name}</span>
                {/* A connected assistant (spec 0023): its name is what it called itself; revoking it disconnects it. */}
                {k.kind === "assistant" && <Badge variant="outline">Connected assistant</Badge>}
                <span className="text-muted-foreground">{k.scopes.map((s) => SCOPE_LABEL[s as Scope] ?? s).join(", ")}</span>
                {k.export_id && <span className="min-w-0 break-words text-muted-foreground">fetches {exports.find((x) => x.id === k.export_id)?.name ?? (role === "owner" || role === "admin" ? "a deleted Scheduled Export" : "a Scheduled Export")}</span>}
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
        <FieldSet className="min-w-0 gap-3">
          <FieldLegend variant="label">What it may do</FieldLegend>
          <SelectAllScopes listed={offered} tickable={together(offered)} current={scopes} onChange={setScopes} className="font-medium" hint={offered.some((s) => ALONE.includes(s)) ? `Leaves out ${offered.filter((s) => ALONE.includes(s)).map((s) => `“${SCOPE_LABEL[s]}”`).join(" and ")}, which ${offered.filter((s) => ALONE.includes(s)).length > 1 ? "go" : "goes"} with nothing else.` : undefined} />
          {groups.map((g) => (
            <FieldSet key={g.title} className="min-w-0 gap-0">
              {/* A group of one box needs no box of its own. */}
              <FieldLegend variant="label" className="mb-0 text-muted-foreground">
                {together(g.scopes).length > 1 ? <SelectAllScopes listed={g.scopes} tickable={together(g.scopes)} current={scopes} onChange={setScopes} label={g.title} name={`Select all: ${g.title}`} /> : g.title}
              </FieldLegend>
              <div className="grid items-start gap-x-6 sm:grid-cols-2">
                {g.scopes.map((s) => <ScopeBox key={s} scope={s} checked={scopes.includes(s)} onChange={(v) => setScopes(toggled(scopes, s, Boolean(v)))} />)}
              </div>
            </FieldSet>
          ))}
        </FieldSet>
        {fetches && (
          <Field>
            <FieldLabel htmlFor="new-key-export">Which Scheduled Export</FieldLabel>
            <NativeSelect id="new-key-export" value={exportId} onChange={(e) => setExportId(e.target.value)} className="w-full">
              <option value="">Choose one</option>
              {exports.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </NativeSelect>
            <FieldDescription>The key reads the files of this one only. Make another key for another export.</FieldDescription>
          </Field>
        )}
        <Field>
          <FieldLabel htmlFor="new-key-until">Until</FieldLabel>
          <Input id="new-key-until" type="date" value={expires} min={inDays(1)} max={inDays(365)} onChange={(e) => setExpires(e.target.value)} />
        </Field>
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
