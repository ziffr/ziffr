// Workspaces (spec 0066; GLOSSARY: Workspace, Trial Workspace, Workspace Limit, Installation Admin): every Workspace's
// name, Owners, kind, dates, limit and counts, for Installation Admins only. Nothing a Workspace holds is read; the core
// checks the admin and every change again.
import { installationWorkspaces } from "@ziffr/core/installation-workspaces";
import { panelPageActor } from "@/lib/installation";
import { PanelFilters, PanelPager, PanelSearch } from "../panel-list";
import { PanelShell } from "../panel-nav";
import { WorkspaceList } from "./list";

const PATH = "/installation/workspaces";

export default async function WorkspacesPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; filter?: string }> }) {
  const actor = await panelPageActor(PATH);
  const query = await searchParams;
  const workspaces = await installationWorkspaces(actor, { search: query.q, page: query.page, filter: query.filter });
  return (
    <PanelShell current="workspaces" title="Workspaces" sub="Each Workspace's name, Owners, kind, limit and counts, never what it holds. The demo and Practice Workspaces are not listed. Only Installation Admins see this page.">
      <PanelSearch path={PATH} search={workspaces.search} label="Search by Workspace name, or an Owner's name or email address" filters={workspaces.filters} />
      <PanelFilters path={PATH} search={workspaces.search} on={workspaces.filters} chips={[{ id: "trial", label: "Trial" }, { id: "trial_ending", label: "Trial ending" }]} />
      {workspaces.limitsPinned && <p className="mb-3 max-w-[62ch] text-sm text-muted-foreground">Workspace Limits are set by Ziffr Cloud on this Installation, so they cannot be changed here.</p>}
      {workspaces.rows.length
        ? <WorkspaceList workspaces={workspaces.rows} pinned={workspaces.limitsPinned} />
        : <p className="text-sm">{workspaces.search ? "No Workspace matches this search." : "No Workspaces yet."}</p>}
      <PanelPager path={PATH} noun={["Workspace", "Workspaces"]} total={workspaces.total} page={workspaces.page} pages={workspaces.pages} search={workspaces.search} filters={workspaces.filters} />
    </PanelShell>
  );
}
