// "People in your Organisation" (GLOSSARY: Organisation, Organisation Admin, Allowance; spec 0114): who works in the Organisation's
// Workspaces, in which role, how many Metrics each owns (counts only, never a name or a value), who is invited, and how much of
// each Allowance is used. For its Organisation Admins only, and only where the screens are on; anyone else gets "not found".
import Link from "next/link";
import { notFound } from "next/navigation";
import { Forbidden } from "@ziffr/core/actor";
import { organisationOfWorkspaceId } from "@ziffr/core/organisations";
import { listOrganisationPeople, type OrganisationAllowanceUse } from "@ziffr/core/organisation-people";
import { ListPage } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { currentActor } from "@/lib/viewer";
import { DeletedBlocks } from "./deleted-blocks";
import { BlockButton, MakeAdminButton, RemoveButton, StepDownButton, UnblockButton } from "./buttons";

/** Always read fresh: who works here changes while people are added and removed. */
export const dynamic = "force-dynamic";

const ROLE: Record<string, string> = { owner: "Owner", admin: "Admin", member: "Member", guest: "Guest" };
const usedOf = (a: OrganisationAllowanceUse) => (a.limit === null ? `${a.used}, no limit` : `${a.used} of ${a.limit}`);
const metrics = (n: number) => `${n} ${n === 1 ? "Metric" : "Metrics"}`;

export default async function OrganisationPeoplePage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string }> }) {
  const query = await searchParams;
  const actor = await currentActor();
  const organisation = await organisationOfWorkspaceId(actor.workspaceId);
  const search = typeof query.q === "string" ? query.q.slice(0, 100) : "";
  const page = Number(query.page) || 1;
  let list;
  try {
    list = await listOrganisationPeople({ personId: actor.personId, organisationId: organisation.id }, { search, page });
  } catch (e) {
    if (e instanceof Forbidden) notFound();
    throw e;
  }
  const last = Math.max(1, Math.ceil(list.total / list.pageSize));
  const href = (p: number) => `/organisation/people?${new URLSearchParams({ ...(search ? { q: search } : {}), page: String(p) })}`;
  return (
    <ListPage title="People" sub={`Who works in ${organisation.name}'s Workspaces. You see who and how many Metrics they own, never what is in them.`} keepOnPhone
      filters={
        <form action="/organisation/people" className="flex w-full gap-2" role="search">
          <Input name="q" defaultValue={search} placeholder="Name or email" aria-label="Search people" className="h-11 min-w-0 flex-1 text-base md:h-9 md:text-sm" />
          <Button type="submit" variant="outline" className="h-11 md:h-9">Search</Button>
        </form>
      }>
      <Card className="gap-1 p-4 text-sm">
        <p>People: {usedOf(list.allowances.people)}</p>
        <p>Guests: {usedOf(list.allowances.guests)}</p>
        <p>Workspaces: {usedOf(list.allowances.workspaces)}</p>
      </Card>
      {list.people.length === 0 && <p className="text-sm text-muted-foreground">{search ? "Nobody matches that." : "Nobody works in these Workspaces yet."}</p>}
      <ul className="flex flex-col gap-3">
        {list.people.map((p) => (
          <li key={p.personId}>
            <Card className="gap-2 p-4">
              <div className="min-w-0">
                <p className="font-medium break-words">{p.name}{p.isOrganisationAdmin && <span className="ml-2 text-xs text-muted-foreground">Organisation Admin</span>}{p.blocked && <span className="ml-2 text-xs font-medium text-destructive">Blocked</span>}</p>
                {p.email && <p className="text-sm text-muted-foreground break-all">{p.email}</p>}
              </div>
              <ul className="flex flex-col gap-1 text-sm">
                {p.workspaces.map((w) => <li key={w.workspaceId} className="break-words">{w.workspaceName}: {ROLE[w.role] ?? w.role}, {metrics(w.metricsOwned)}</li>)}
              </ul>
              {p.personId === actor.personId ? (p.isOrganisationAdmin && <StepDownButton />)
                : !p.isOrganisationAdmin && (
                  <div className="flex flex-col gap-2">
                    {!p.blocked && p.workspaces.some((w) => w.role !== "guest") && <MakeAdminButton personId={p.personId} name={p.name} />}
                    <RemoveButton personId={p.personId} name={p.name} workspaces={p.workspaces.map((w) => ({ id: w.workspaceId, name: w.workspaceName }))} />
                    {p.blocked ? <UnblockButton personId={p.personId} name={p.name} /> : <BlockButton personId={p.personId} name={p.name} />}
                  </div>
                )}
            </Card>
          </li>
        ))}
      </ul>
      {last > 1 && (
        <nav className="flex items-center justify-between text-sm" aria-label="Pages">
          {list.page > 1 ? <Link href={href(list.page - 1)} className="inline-flex min-h-11 items-center">Previous</Link> : <span />}
          <span>Page {list.page} of {last}</span>
          {list.page < last ? <Link href={href(list.page + 1)} className="inline-flex min-h-11 items-center">Next</Link> : <span />}
        </nav>
      )}
      <DeletedBlocks blocks={list.deletedBlocks} />
      {list.invitations.length > 0 && (
        <section aria-labelledby="waiting" className="flex flex-col gap-2">
          <h2 id="waiting" className="text-base font-semibold">Waiting to join</h2>
          <ul className="flex flex-col gap-2 text-sm">
            {list.invitations.map((i, n) => <li key={n} className="break-words">{i.email ?? "A link"}: {ROLE[i.role] ?? i.role} in {i.workspaceName}{i.invitedBy ? `, invited by ${i.invitedBy}` : ""}</li>)}
          </ul>
        </section>
      )}
    </ListPage>
  );
}
