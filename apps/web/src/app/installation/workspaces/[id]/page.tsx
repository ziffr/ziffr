// One Workspace (spec 0084 ticket B6; GLOSSARY: Workspace, Trial Workspace, Workspace Limit, Role): its account facts, the
// actions an Installation Admin has (limit, trial days, close), and the audit lines about it. Nothing the Workspace holds is
// read and no member is named but its Owners; the core asks again.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Forbidden } from "@ziffr/core/actor";
import { installationWorkspaceDetail } from "@ziffr/core/installation-details";
import { TRIAL_EXTEND_MAX_DAYS } from "@ziffr/core/installation-workspaces";
import { panelPageActor } from "@/lib/installation";
import { RelativeTime } from "@/components/relative-time";
import { Button } from "@/components/ui/button";
import { RoleCounts } from "../../panel-list";
import { PanelShell } from "../../panel-nav";
import { AuditLines } from "../../audit-lines";
import { LimitSetBy } from "../../workspace-limits";
import { limitWords } from "../../limit-words";
import { KindBadges, TrialWords } from "../words";
import { WorkspaceActions } from "../workspace-actions";

export default async function WorkspacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await panelPageActor(`/installation/workspaces/${encodeURIComponent(id)}`);
  const d = await installationWorkspaceDetail(actor, id).catch((e) => { if (e instanceof Forbidden) notFound(); throw e; });
  const w = d.workspace;
  return (
    <PanelShell current="workspaces" title={<span className="flex flex-wrap items-center gap-2">{w.name}<KindBadges workspace={w} /></span>}
      keepOnPhone sub={<><Link href="/installation/workspaces" className="underline underline-offset-2">All Workspaces</Link>. Account facts only, never what it holds.</>}>
      <div className="layout-reading space-y-6 text-sm">
        <section aria-labelledby="facts" className="rounded-[var(--radius-card)] border border-border p-4">
          <h2 id="facts" className="mb-2 font-medium">Facts</h2>
          <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-2 gap-y-1 sm:grid-cols-[10rem_minmax(0,1fr)]">
            <dt className="text-muted-foreground">Owners</dt><dd>{w.owners.length ? w.owners.map((o) => o.name).join(", ") : "No Owner"}</dd>
            {w.organisation && (
              <>
                <dt className="text-muted-foreground">Organisation</dt><dd className="break-words">{w.organisation.name}</dd>
                <dt className="text-muted-foreground">Organisation Admins</dt><dd className="break-words">{d.organisationAdmins.length ? d.organisationAdmins.map((o) => o.name).join(", ") : "None"}</dd>
              </>
            )}
            <dt className="text-muted-foreground">Trial</dt><dd><TrialWords workspace={w} /></dd>
            <dt className="text-muted-foreground">People by Role</dt><dd><RoleCounts roles={w.roles} /></dd>
            <dt className="text-muted-foreground">Limit</dt><dd>{limitWords(w)}{w.overSince && <>, over it since <RelativeTime at={w.overSince} /></>}<LimitSetBy row={w} /></dd>
            <dt className="text-muted-foreground">Made</dt><dd><RelativeTime at={w.createdAt} /></dd>
            <dt className="text-muted-foreground">Last used</dt><dd>{w.lastUsedAt ? <RelativeTime at={w.lastUsedAt} /> : "Never"}</dd>
          </dl>
        </section>
        <section id="actions" aria-labelledby="actions-h" className="rounded-[var(--radius-card)] border border-border p-4">
          <h2 id="actions-h" className="mb-2 font-medium">Actions</h2>
          <WorkspaceActions workspace={w} pinned={d.limitsPinned} maxDays={TRIAL_EXTEND_MAX_DAYS} />
        </section>
        <section aria-labelledby="audit" className="rounded-[var(--radius-card)] border border-border p-4">
          <h2 id="audit" className="mb-2 font-medium">Audit lines about it</h2>
          <AuditLines lines={d.audit} />
        </section>
        <section aria-labelledby="danger" className="rounded-[var(--radius-card)] border border-destructive/60 p-4">
          <h2 id="danger" className="mb-2 font-medium text-destructive">Danger zone</h2>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled>Request deletion</Button>
            <Button type="button" variant="outline" size="sm" disabled>Erase now</Button>
          </div>
          <p className="mt-2 max-w-[62ch] text-xs text-muted-foreground">Request deletion and Erase now come in a later release; they do nothing yet. Closing is under Actions.</p>
        </section>
      </div>
    </PanelShell>
  );
}
