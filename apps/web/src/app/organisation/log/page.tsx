// "Organisation Log" (GLOSSARY: Organisation Log, Organisation Admin; spec 0114): what the Organisation's Admins did and what was done
// to its people, one plain line each, newest first. Never content. For Organisation Admins only, and only where the screens are on;
// anyone else gets "not found". A filter by kind and a search by person; the kind and the term are checked in the core.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Forbidden } from "@ziffr/core/actor";
import { organisationOfWorkspaceId } from "@ziffr/core/organisations";
import { organisationLog } from "@ziffr/core/organisation-log-screen";
import { ListPage } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { currentActor } from "@/lib/viewer";

/** Always read fresh: lines are written while Admins work. */
export const dynamic = "force-dynamic";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";

export default async function OrganisationLogPage({ searchParams }: { searchParams: Promise<{ q?: string; kind?: string; page?: string }> }) {
  const query = await searchParams;
  const actor = await currentActor();
  const organisation = await organisationOfWorkspaceId(actor.workspaceId);
  const search = typeof query.q === "string" ? query.q.slice(0, 100) : "";
  const kind = typeof query.kind === "string" ? query.kind.slice(0, 60) : "";
  let log;
  try {
    log = await organisationLog({ personId: actor.personId, organisationId: organisation.id }, { person: search, kind, page: Number(query.page) || 1 });
  } catch (e) {
    if (e instanceof Forbidden) notFound();
    throw e;
  }
  const last = Math.max(1, Math.ceil(log.total / log.pageSize));
  const href = (p: number) => `/organisation/log?${new URLSearchParams({ ...(search ? { q: search } : {}), ...(kind ? { kind } : {}), page: String(p) })}`;
  return (
    <ListPage title="Organisation Log" sub={`What ${organisation.name}'s Admins did and what was done to its people. Names and numbers only, never what is in a Workspace.`} keepOnPhone
      filters={
        <form action="/organisation/log" className="flex w-full flex-col gap-2 md:flex-row" role="search">
          <NativeSelect name="kind" defaultValue={log.kinds.includes(kind as never) ? kind : ""} aria-label="Kind of line" className="w-full md:w-56">
            <option value="">All kinds</option>
            {log.kinds.map((k) => <option key={k} value={k}>{k}</option>)}
          </NativeSelect>
          <Input name="q" defaultValue={search} placeholder="Search by person" aria-label="Search by person" className="h-11 flex-1 text-base md:h-9 md:text-sm" />
          <Button type="submit" variant="outline" className="h-11 md:h-9">Show</Button>
        </form>
      }>
      {log.tooBroad && <p className="text-sm text-muted-foreground" role="status">The log is long, so older lines may be missing from this search. Type more of the name or the address.</p>}
      {log.entries.length === 0 && <p className="text-sm text-muted-foreground">{search || kind ? "Nothing matches that." : "Nothing has happened yet."}</p>}
      <ul className="flex flex-col gap-3">
        {log.entries.map((e) => (
          <li key={e.id}>
            <Card className="gap-1 p-4">
              <p className="text-sm break-words">{e.text}</p>
              <p className="text-xs text-muted-foreground"><time dateTime={e.at}>{when(e.at)}</time> · {e.kind}</p>
            </Card>
          </li>
        ))}
      </ul>
      {last > 1 && (
        <nav className="flex items-center justify-between text-sm" aria-label="Pages">
          {log.page > 1 ? <Link href={href(log.page - 1)} className="inline-flex min-h-11 min-w-11 items-center justify-center">Previous</Link> : <span />}
          <span>Page {log.page} of {last}</span>
          {log.page < last ? <Link href={href(log.page + 1)} className="inline-flex min-h-11 min-w-11 items-center justify-center">Next</Link> : <span />}
        </nav>
      )}
    </ListPage>
  );
}
