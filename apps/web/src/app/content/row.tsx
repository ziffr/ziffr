// Content (GLOSSARY: Content, Dashboard, Deck, Deck Template, Finding, Snapshot, View Link). One row of the Content page:
// the thing with the icon and label of its kind, and under it its parts, the first ones shown and the rest folded away. Draws only what
// `listContent` sent, which holds nothing the viewer may not see.
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { format, parseISO } from "date-fns";
import type { ContentItem, ContentKind, ContentRow } from "@ziffr/core/content-list";
import { LinkPressed } from "@/components/link-pressed";
import { BringBack } from "./bring-back";
import { ContentTick } from "./bulk-bar";
import { KindIcon, KindLabel } from "./kind";
import { KIND_LABELS, KIND_ONE } from "./params";

/** How many parts show before the rest are folded. */
const OPEN_PARTS = 2;

/** Where an item opens: its own page or the page it belongs to; nowhere when the viewer may not see that. */
function pathOf(i: ContentItem): string | null {
  if (i.kind === "dashboard") return `/dashboards/${i.id}`;
  if (i.kind === "deck") return `/decks/${i.id}`;
  if (i.kind === "deck_template") return "/decks";
  if (!i.parent) return null;
  if (i.kind === "snapshot") return `/dashboards/${i.parent.id}/snapshots/${i.id}`;
  return `/${i.parent.type === "dashboard" ? "dashboards" : "decks"}/${i.parent.id}`;
}

const day = (iso: string) => format(parseISO(iso), "d MMM yyyy");

/** What a line says of sharing, a link and its date, only from what the core gave. */
function aboutOf(i: ContentItem): string[] {
  if (i.kind === "view_link" && i.link) return [i.link.revoked ? "Revoked" : `Ends ${day(i.link.expiresAt)}${i.link.frozen ? " · frozen" : ""}`, `Created ${day(i.changedAt)}`];
  if (i.kind === "snapshot") return [`Taken ${day(i.changedAt)}`];
  if (i.kind === "finding") return [`Created ${day(i.changedAt)}`];
  const changed = `${i.createdOnly ? "Created" : "Changed"} ${day(i.changedAt)}`;
  if (i.kind !== "dashboard" && i.kind !== "deck") return [changed];
  const who = i.sharedWith === 0 ? "Only the owner" : `${i.sharedWith} ${i.sharedWith === 1 ? "person" : "people"}`;
  return [i.hasViewLink ? `${who} · View Link` : who, changed];
}

const ticks = (i: ContentItem): i is ContentItem & { kind: "view_link" | "dashboard" | "deck" | "deck_template" } =>
  i.kind === "dashboard" || i.kind === "deck" || i.kind === "deck_template" || (i.kind === "view_link" && !i.link?.revoked);

/** The line's words, as a link where there is a page to open. */
function Line({ item, owner, part }: { item: ContentItem; owner: string; part?: boolean }) {
  // A locked Starter Kit's things are named, not opened.
  const path = item.locked ? null : pathOf(item);
  const meta = [owner, ...(item.archived ? ["Archived"] : []), ...(item.locked ? ["Locked"] : []), ...aboutOf(item)].filter(Boolean).join(" · ");
  const inside = (
    <>
      <KindIcon kind={item.kind} />
      <span className="min-w-0 flex-1">
        <span className={part ? "block text-sm [overflow-wrap:anywhere]" : "block font-medium [overflow-wrap:anywhere]"}>{item.name || "Untitled"}</span>
        <span className="block text-xs text-muted-foreground [overflow-wrap:anywhere]">
          <KindLabel kind={item.kind} />{meta && ` · ${meta}`}
        </span>
      </span>
    </>
  );
  const look = "relative flex min-h-11 min-w-0 flex-1 items-center gap-3 py-2";
  if (!path) return <div className={look}>{inside}</div>;
  return (
    <Link href={path} className={`${look} hover:bg-[var(--muted)]`}>
      {inside}
      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground/40" />
      <LinkPressed />
    </Link>
  );
}

/** "2 Snapshots, 1 Finding" for the folded parts. */
function summed(parts: ContentItem[]): string {
  const by = new Map<ContentKind, number>();
  for (const p of parts) by.set(p.kind, (by.get(p.kind) ?? 0) + 1);
  return [...by].map(([k, n]) => `${n} ${n === 1 ? KIND_ONE[k] : KIND_LABELS[k]}`).join(", ");
}

/** One row. `searching` opens every part, so a match inside is in sight; `wide` (Owner or Admin) has the checkboxes. */
export function ContentRowView({ row, wide, searching, ownerName }: { row: ContentRow; wide: boolean; searching: boolean; ownerName: (id: string) => string }) {
  // Owners and Admins tick things to act on them together; the core checks every id again. A row shown only for a part has no box.
  const tick = (i: ContentItem, shown: boolean) => !wide ? null : shown && ticks(i)
    ? <ContentTick id={i.id} kind={i.kind} name={i.name || KIND_ONE[i.kind]} archived={i.archived} />
    : <span aria-hidden className="size-11 shrink-0" />;
  const open = searching || !row.matched ? row.parts : row.parts.slice(0, OPEN_PARTS);
  const folded = row.parts.slice(open.length);
  const part = (p: ContentItem) => (
    <li key={`${p.kind}:${p.id}`} className="flex items-center">
      {tick(p, true)}
      <Line item={p} owner={wide && p.ownerId !== row.ownerId ? ownerName(p.ownerId) : ""} part />
    </li>
  );
  // The parts start past the checkbox (when there is one) and the row's icon.
  const indent = "ml-4 border-l border-[var(--border)] pl-2 sm:ml-10";
  return (
    <li className="border-b border-[var(--border)] py-1">
      <div className="flex items-center">
        {tick(row, row.matched)}
        <Line item={row} owner={wide ? ownerName(row.ownerId) : ""} />
        {/* A Member has no tick boxes: their own archived things come back from here. */}
        {!wide && row.archived && (row.kind === "dashboard" || row.kind === "deck") && <BringBack kind={row.kind} id={row.id} name={row.name || KIND_ONE[row.kind]} />}
      </div>
      {open.length > 0 && <ul aria-label={`Parts of ${row.name || KIND_ONE[row.kind]}`} className={indent}>{open.map(part)}</ul>}
      {folded.length > 0 && (
        <details className={indent}>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm underline underline-offset-2">{folded.length} more: {summed(folded)}</summary>
          <ul>{folded.map(part)}</ul>
        </details>
      )}
      {row.partsTotal > row.parts.length && <p className={`${indent} py-2 text-xs text-muted-foreground`}>{row.partsTotal - row.parts.length} older ones are on its own page.</p>}
    </li>
  );
}
