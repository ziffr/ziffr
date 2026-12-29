// Content (GLOSSARY: Content, Dashboard, Deck, View Link, Snapshot, Deck Template, Finding; spec 0084 part C, ticket C2): the
// one list of what people made in the Workspace. Owners and Admins see what they may see and, per owner, how many items they
// may not ("Private items of Ben: 3": a number, never a name); a Member's page is "My content", their own things; a Guest has
// none. Only `listContent` reads: it sends what this viewer may see and nothing more, so nothing is filtered again here. One row
// per dashboard, deck or Deck Template with its Findings, Snapshots and View Links under it (`row.tsx`), tabs by kind, one
// control row, the filters in a sheet. Owners and Admins tick View Links to revoke them together (ticket C3) and Dashboards
// and Decks to hand them over, or hand over everything of one person from the count row (ticket C4); archive hides them from the lists, ticked or everything of one person, and can be taken back.
import Link from "next/link";
import { redirect } from "next/navigation";
import { CONTENT_KINDS, listContent } from "@ziffr/core/content-list";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { currentActor } from "@/lib/viewer";
import { getProfiles } from "@/lib/data";
import { cn } from "@/lib/utils";
import { ContentBulkBar } from "./bulk-bar";
import { ContentControls, type Chip } from "./controls";
import { PrivateRow } from "./private-row";
import { ContentRowView } from "./row";
import { ContentTabs } from "./tabs";
import { DAYS_CHOICES, KIND_LABELS, href, readParams } from "./params";

type Raw = Record<string, string | string[] | undefined>;

export default async function ContentPage({ searchParams }: { searchParams: Promise<Raw> }) {
  const actor = await currentActor();
  // A Guest has no page and no link; the core refuses too.
  if (actor.role === "guest") redirect("/");
  const wide = actor.role === "owner" || actor.role === "admin";
  const { sp, kinds, query, filters, page } = readParams(await searchParams);
  const [list, people] = await Promise.all([
    listContent(actor, { kinds, query, filters, page }),
    getProfiles(),
  ]);
  const name = (id: string) => people.find((p) => p.id === id)?.name ?? "a former member";
  const ownerName = (id: string) => (id === actor.personId ? "You" : name(id));
  // Members who can take things over (never a Guest or a Contact): names and ids only, for the hand-over question.
  const takers = wide ? people.filter((p) => !p.contact && p.role !== "guest").map((p) => ({ id: p.id, name: p.name })) : [];
  const owners = wide ? people.filter((p) => !p.contact).map((p) => ({ id: p.id, label: p.name })) : [];
  // The tabs are the three kinds of row; any other choice of kinds (from the filters) is shown as a chip instead.
  const rowKinds = ["dashboard", "deck", "deck_template"] as const;
  const tabbed = kinds.length === 1 && (rowKinds as readonly string[]).includes(kinds[0]);
  const tabs = [
    { label: "All", count: list.counts.all, href: href(sp, { kinds: "" }), active: kinds.length === 0 },
    ...rowKinds.map((k) => ({ label: KIND_LABELS[k], count: list.counts[k], href: href(sp, { kinds: k }), active: tabbed && kinds[0] === k })),
  ];
  const chips: Chip[] = [
    ...(kinds.length && !tabbed ? [{ key: "kinds", label: kinds.map((k) => KIND_LABELS[k]).join(", "), removeHref: href(sp, { kinds: "" }) }] : []),
    ...(query ? [{ key: "q", label: `Search: ${query}`, removeHref: href(sp, { q: "" }) }] : []),
    ...(filters.ownerId ? [{ key: "owner", label: `Owner: ${ownerName(filters.ownerId)}`, removeHref: href(sp, { owner: "" }) }] : []),
    ...(filters.shared ? [{ key: "shared", label: filters.shared === "private" ? "Only the owner" : "Shared with other people", removeHref: href(sp, { shared: "" }) }] : []),
    ...(filters.unchangedDays ? [{ key: "days", label: `Not changed for ${filters.unchangedDays} days`, removeHref: href(sp, { days: "" }) }] : []),
    ...(filters.hasViewLink ? [{ key: "link", label: "Has a View Link", removeHref: href(sp, { link: "" }) }] : []),
  ];
  // Everyone else who owns a Dashboard or Deck, for "everything of" them; an Admin leaves an Owner's things alone, as the core does.
  const others = list.owners.filter((o) => !list.privateCounts.some((c) => c.ownerId === o.ownerId) && (actor.role === "owner" || people.find((p) => p.id === o.ownerId)?.role !== "owner"));
  const last = Math.max(1, Math.ceil(list.total / list.pageSize));
  const narrowed = chips.length > 0 || kinds.length > 0;
  return (
    <>
      <PageHeader title={wide ? "Content" : "My content"} sub={wide ? "Everything people made in this Workspace that you may see" : "Everything you made in this Workspace"} />
      <div className="layout-reading space-y-4">
        <ContentTabs tabs={tabs} />
        <ContentControls
          q={query} kinds={kinds.join(",")} owner={sp.owner ?? ""} shared={sp.shared ?? ""} days={sp.days ?? ""} link={sp.link ?? ""}
          kindOptions={CONTENT_KINDS.map((k) => ({ id: k, label: KIND_LABELS[k] }))}
          owners={owners}
          dayOptions={DAYS_CHOICES.map((d) => ({ id: String(d), label: `${d} days` }))}
          chips={chips}
          clearHref="/content"
        />

        {/* Per owner, how many items the viewer may not see: a number only (spec 0084 decision 13); it lets an Owner or Admin find who to ask. Only Owners and Admins are sent any. */}
        {wide && list.privateCounts.length > 0 && (
          <section aria-label="Private items">
            <ul className="space-y-0.5 text-sm text-muted-foreground">
              {list.privateCounts.map((c) => <PrivateRow key={c.ownerId} ownerId={c.ownerId} name={ownerName(c.ownerId)} count={c.count} takers={takers} />)}
            </ul>
          </section>
        )}

        {wide && others.length > 0 && (
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center text-sm underline underline-offset-2">Everything of one person</summary>
            <ul className="space-y-0.5 text-sm text-muted-foreground">
              {others.map((o) => <PrivateRow key={o.ownerId} ownerId={o.ownerId} name={name(o.ownerId)} count={o.count} takers={takers} hidden={false} self={o.ownerId === actor.personId} />)}
            </ul>
          </details>
        )}

        {list.truncated && <p role="status" className="text-sm text-muted-foreground">This Workspace has more than the list can read at once, so it may be incomplete. Narrow it with a search or a filter.</p>}

        {list.items.length === 0 ? (
          <p className="rounded-[var(--radius-card)] border border-dashed border-[var(--border)] p-4 text-sm text-muted-foreground">
            {narrowed ? "Nothing matches these choices." : wide ? "Nothing here yet. Dashboards, Decks and the rest that people make show up here." : "You have not made anything yet."}
            {narrowed && <> <Link href="/content" className="underline">Clear all</Link></>}
          </p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground" aria-live="polite">{list.total} {list.total === 1 ? "item" : "items"}</p>
            <ul className="border-t border-[var(--border)]">
              {list.items.map((row) => <ContentRowView key={`${row.kind}:${row.id}`} row={row} wide={wide} searching={!!query} ownerName={ownerName} />)}
            </ul>
            {wide && <ContentBulkBar list={`${JSON.stringify(sp)}:${list.items.length}`} takers={takers} />}
          </>
        )}

        {last > 1 && (
          <nav aria-label="Pages" className="flex items-center justify-between gap-2 text-sm">
            {page > 1 ? <Link href={href(sp, { page: page - 1 > 1 ? String(page - 1) : "" })} className={cn(buttonVariants({ variant: "outline" }), "h-11")}>Previous</Link> : <span />}
            <span className="text-muted-foreground">Page {page} of {last}</span>
            {page < last ? <Link href={href(sp, { page: String(page + 1) })} className={cn(buttonVariants({ variant: "outline" }), "h-11")}>Next</Link> : <span />}
          </nav>
        )}
      </div>
    </>
  );
}
