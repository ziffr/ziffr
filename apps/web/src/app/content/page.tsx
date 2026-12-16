// Content (GLOSSARY: Content, Dashboard, Deck, View Link, Snapshot, Deck Template, Finding; spec 0084 part C, ticket C2): the
// one list of what people made in the Workspace. Owners and Admins see what they may see and, per owner, how many items they
// may not ("Private items of Ben: 3": a number, never a name); a Member's page is "My content", their own things; a Guest has
// none. Only `listContent` reads: it sends what this viewer may see and nothing more, so nothing is filtered again here. Flat
// rows on a thin line, a whole row is the link (44 px), one control row, the filters in a sheet. Owners and Admins
// tick View Links to revoke them together (ticket C3) and Dashboards and Decks to hand them over, or hand over everything of
// one person from the count row (ticket C4); archive and delete come with C5.
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { format, parseISO } from "date-fns";
import { CONTENT_KINDS, listContent, type ContentItem } from "@ziffr/core/content-list";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { LinkPressed } from "@/components/link-pressed";
import { currentActor } from "@/lib/viewer";
import { getProfiles } from "@/lib/data";
import { cn } from "@/lib/utils";
import { ContentBulkBar, ContentTick } from "./bulk-bar";
import { ContentControls, type Chip } from "./controls";
import { PrivateRow } from "./private-row";
import { DAYS_CHOICES, KIND_LABELS, KIND_ONE, href, readParams } from "./params";

type Raw = Record<string, string | string[] | undefined>;

/** Where a row opens: its own page, or the page of what it belongs to. */
function pathOf(i: ContentItem): string {
  if (i.kind === "dashboard") return `/dashboards/${i.id}`;
  if (i.kind === "deck") return `/decks/${i.id}`;
  if (i.kind === "deck_template") return "/decks";
  if (i.kind === "snapshot") return `/dashboards/${i.parent?.id}/snapshots/${i.id}`;
  if (i.parent) return `/${i.parent.type === "dashboard" ? "dashboards" : "decks"}/${i.parent.id}`;
  return "/dashboards";
}

/** What a row says of its sharing or its link, only from what the core gave (it holds nothing the viewer may not see). */
function aboutOf(i: ContentItem): string {
  if (i.kind === "view_link" && i.link) return i.link.revoked ? "Revoked" : `Ends ${format(parseISO(i.link.expiresAt), "d MMM yyyy")}${i.link.frozen ? " · frozen" : ""}`;
  if (i.kind === "dashboard" || i.kind === "deck") {
    const who = i.sharedWith === 0 ? "Only the owner" : `${i.sharedWith} ${i.sharedWith === 1 ? "person" : "people"}`;
    return i.hasViewLink ? `${who} · View Link` : who;
  }
  return "";
}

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
  const chips: Chip[] = [
    ...(kinds.length ? [{ key: "kinds", label: kinds.map((k) => KIND_LABELS[k]).join(", "), removeHref: href(sp, { kinds: "" }) }] : []),
    ...(query ? [{ key: "q", label: `Search: ${query}`, removeHref: href(sp, { q: "" }) }] : []),
    ...(filters.ownerId ? [{ key: "owner", label: `Owner: ${ownerName(filters.ownerId)}`, removeHref: href(sp, { owner: "" }) }] : []),
    ...(filters.shared ? [{ key: "shared", label: filters.shared === "private" ? "Only the owner" : "Shared with other people", removeHref: href(sp, { shared: "" }) }] : []),
    ...(filters.unchangedDays ? [{ key: "days", label: `Not changed for ${filters.unchangedDays} days`, removeHref: href(sp, { days: "" }) }] : []),
    ...(filters.hasViewLink ? [{ key: "link", label: "Has a View Link", removeHref: href(sp, { link: "" }) }] : []),
  ];
  const last = Math.max(1, Math.ceil(list.total / list.pageSize));
  const narrowed = chips.length > 0;
  return (
    <>
      <PageHeader title={wide ? "Content" : "My content"} sub={wide ? "Everything people made in this Workspace that you may see" : "Everything you made in this Workspace"} />
      <div className="layout-reading space-y-4">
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
              {list.items.map((i) => (
                <li key={`${i.kind}:${i.id}`} className="flex items-center border-b border-[var(--border)]">
                  {/* Owners and Admins tick View Links to revoke them together; the core checks every id again. */}
                  {wide && (i.kind === "dashboard" || i.kind === "deck" || i.kind === "deck_template" || (i.kind === "view_link" && !i.link?.revoked)) && <ContentTick id={i.id} kind={i.kind} name={i.name || KIND_ONE[i.kind]} />}
                  {wide && !(i.kind === "dashboard" || i.kind === "deck" || i.kind === "deck_template" || (i.kind === "view_link" && !i.link?.revoked)) && <span aria-hidden className="size-11 shrink-0" />}
                  <Link href={pathOf(i)} className="relative flex min-h-11 min-w-0 flex-1 items-center gap-3 py-2.5 hover:bg-[var(--muted)]">
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium [overflow-wrap:anywhere]">{i.name || KIND_ONE[i.kind]}</span>
                      <span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">
                        {[KIND_ONE[i.kind], wide ? ownerName(i.ownerId) : "", aboutOf(i), `Changed ${format(parseISO(i.changedAt), "d MMM yyyy")}`].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground/40" />
                    <LinkPressed />
                  </Link>
                </li>
              ))}
            </ul>
            {wide && <ContentBulkBar list={`${page}:${list.items.length}`} takers={takers} />}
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
