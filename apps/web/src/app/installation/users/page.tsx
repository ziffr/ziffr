// Users (spec 0066 and 0084 ticket B6; GLOSSARY: User, Blocked User, Installation Admin): everyone who signed up at this
// Installation, for its Installation Admins only. Account facts and their Workspaces by Role; the core checks the admin and
// every action again.
import { installationUsers } from "@ziffr/core/installation-users";
import { failingAccountDeletions } from "@ziffr/core/installation-needs";
import { panelPageActor } from "@/lib/installation";
import { PanelFilters, PanelPager, PanelSearch } from "../panel-list";
import { PanelShell } from "../panel-nav";
import { UserList } from "./list";

const PATH = "/installation/users";
const CHIPS = [{ id: "blocked", label: "Blocked" }, { id: "never_signed_in", label: "Never signed in" }, { id: "admins", label: "Installation Admins" }];

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; filter?: string }> }) {
  const actor = await panelPageActor(PATH);
  const query = await searchParams;
  const users = await installationUsers(actor, { search: query.q, page: query.page, filter: query.filter });
  // Deletions the job refused or keeps failing, by id only (spec 0071).
  const failing = await failingAccountDeletions(actor).catch(() => []);
  return (
    <PanelShell current="users" title="Users" sub="Everyone who signed up at this Ziffr: their account, never what is in a Workspace. Only Installation Admins see this page.">
      {failing.length > 0 && (
        <section aria-label="Account deletions that need attention" className="text-sm">
          <h2 className="font-medium">Account deletions that were refused or failed</h2>
          <ul className="mt-1 list-disc pl-5">
            {failing.map((f) => <li key={f.personId}><code className="break-all">{f.personId}</code>: {f.reason === "failed" ? "keeps failing, the job tries again" : f.reason === "only_admin" ? "the only Installation Admin" : f.reason === "organisation_admin" ? "the only Organisation Admin" : "owns a Workspace"}</li>)}
          </ul>
        </section>
      )}
      <PanelSearch path={PATH} search={users.search} filters={users.filters} label="Search by name or email address" />
      <PanelFilters path={PATH} search={users.search} chips={CHIPS} on={users.filters} />
      {users.rows.length ? <UserList users={users.rows} /> : <p className="text-sm">{users.search || users.filters.length ? "No User matches this." : "Nobody has signed up yet."}</p>}
      <PanelPager path={PATH} noun={["User", "Users"]} total={users.total} page={users.page} pages={users.pages} search={users.search} filters={users.filters} />
    </PanelShell>
  );
}
