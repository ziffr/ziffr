// One person (spec 0084 ticket B6; GLOSSARY: User, Blocked User, Installation Admin, Role, View Link, Webhook, Feed): their
// account facts, the Workspaces they own and counts of their Roles, counts of what they made and the Installation's audit lines about them,
// for Installation Admins only. Nothing a Workspace holds is read, and the page asks the core again.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Forbidden } from "@ziffr/core/actor";
import { installationUserDetail } from "@ziffr/core/installation-details";
import { panelPageActor } from "@/lib/installation";
import { RelativeTime } from "@/components/relative-time";
import { PanelBadge, PanelDay, USER_STATUS } from "../../panel-list";
import { PanelShell } from "../../panel-nav";
import { AuditLines } from "../../audit-lines";
import { PersonDanger } from "./danger";
import { NameAdmin } from "./name-admin";

export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await panelPageActor(`/installation/users/${encodeURIComponent(id)}`);
  const u = await installationUserDetail(actor, id).catch((e) => { if (e instanceof Forbidden) notFound(); throw e; });
  const status = USER_STATUS[u.status];
  return (
    <PanelShell current="users" title={<span className="flex flex-wrap items-center gap-2">{u.name || "No name yet"}<PanelBadge tone={status.tone}>{status.label}</PanelBadge>{u.installationAdmin && <PanelBadge>Installation Admin</PanelBadge>}</span>}
      keepOnPhone sub={<><Link href="/installation/users" className="underline underline-offset-2">All Users</Link>. Account facts only, never what is in a Workspace.</>}>
      <div className="layout-reading space-y-6 text-sm">
        <section aria-labelledby="facts" className="rounded-[var(--radius-card)] border border-border p-4">
          <h2 id="facts" className="mb-2 font-medium">Facts</h2>
          <dl className="grid grid-cols-[10rem_minmax(0,1fr)] gap-y-1">
            <dt className="text-muted-foreground">Email address</dt><dd className="break-all">{u.email ?? "None"}</dd>
            <dt className="text-muted-foreground">Signed up</dt><dd>{u.signedUpAt ? <PanelDay iso={u.signedUpAt} /> : "Unknown"}</dd>
            <dt className="text-muted-foreground">Last sign-in</dt><dd>{u.lastSignInAt ? <RelativeTime at={u.lastSignInAt} /> : "Never"}</dd>
            <dt className="text-muted-foreground">Account id</dt><dd className="break-all font-mono text-xs">{u.userId}</dd>
          </dl>
        </section>
        <section aria-labelledby="workspaces" className="rounded-[var(--radius-card)] border border-border p-4">
          <h2 id="workspaces" className="mb-2 font-medium">Workspaces they own</h2>
          {u.workspaces.length ? (
            <ul className="divide-y divide-border">
              {u.workspaces.map((w) => (
                <li key={w.workspaceId} className="flex items-center justify-between gap-3 py-1.5">
                  <Link href={`/installation/workspaces/${w.workspaceId}`} className="min-w-0 truncate underline-offset-2 hover:underline">{w.name}</Link>
                  <PanelBadge>Owner</PanelBadge>
                </li>
              ))}
            </ul>
          ) : <p className="text-muted-foreground">They own no Workspace.</p>}
          <p className="mt-2 text-muted-foreground fig">All Roles: {u.roles.owner} Owner, {u.roles.admin} Admin, {u.roles.member} Member, {u.roles.guest} Guest. Only Workspaces they own are named.</p>
        </section>
        {u.organisations.length > 0 && (
          <section aria-labelledby="organisations" className="rounded-[var(--radius-card)] border border-border p-4">
            <h2 id="organisations" className="mb-2 font-medium">Organisations they administer</h2>
            <ul className="divide-y divide-border">
              {u.organisations.map((o) => (
                <li key={o.organisationId} className="py-1.5">
                  <span className="break-words">{o.name}</span>
                  <span className="block text-muted-foreground fig">{o.workspaces} {o.workspaces === 1 ? "Workspace" : "Workspaces"}, {o.admins === 1 ? "they are its only Organisation Admin" : `${o.admins} Organisation Admins`}{o.needsAdmin && o.admins > 1 ? "; no other Admin can act" : ""}</span>
                  {o.needsAdmin && !o.canNameSuccessor && <span className="block text-muted-foreground">They can name another Organisation Admin themselves. If they cannot sign in, block them first.</span>}
                  {o.canNameSuccessor && <NameAdmin userId={id} organisation={{ organisationId: o.organisationId, name: o.name }} />}
                </li>
              ))}
            </ul>
          </section>
        )}
        <section aria-labelledby="made" className="rounded-[var(--radius-card)] border border-border p-4">
          <h2 id="made" className="mb-1 font-medium">Things they made</h2>
          <p className="mb-2 text-muted-foreground">Counts only, those still in use.</p>
          <dl className="grid grid-cols-[10rem_minmax(0,1fr)] gap-y-1 fig">
            <dt className="text-muted-foreground">View Links</dt><dd>{u.made.viewLinks}</dd>
            <dt className="text-muted-foreground">Webhooks</dt><dd>{u.made.webhooks}</dd>
            <dt className="text-muted-foreground">Feeds</dt><dd>{u.made.feeds}</dd>
          </dl>
        </section>
        <section aria-labelledby="audit" className="rounded-[var(--radius-card)] border border-border p-4">
          <h2 id="audit" className="mb-2 font-medium">Audit lines about them</h2>
          <AuditLines lines={u.audit} />
        </section>
        <PersonDanger user={{ userId: u.userId, name: u.name, email: u.email, status: u.status, installationAdmin: u.installationAdmin, you: u.you, roles: u.roles }} />
      </div>
    </PanelShell>
  );
}
