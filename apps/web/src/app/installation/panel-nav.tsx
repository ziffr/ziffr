// The pages of the Installation's panel (spec 0066 and 0084 ticket B1; GLOSSARY: Installation Settings, Installation
// Admin): a grouped list on the left from 768 px, a menu above the page below it, and breadcrumbs. Drawn by each page after
// it checked who is looking, never by a layout, which would show it around a "not found" too.
import Link from "next/link";
import { hostedByCloud } from "@ziffr/core/installation-days";
import { settingsInEffect } from "@ziffr/core/settings-in-effect";
import { PageHeader } from "@/components/page-header";
import { cn } from "@/lib/utils";
import { PANEL_PAGES, type PanelPage, type PanelPageId } from "@/lib/panel-routes";

/** The navigation links in their groups, the page being read marked. */
function Links({ pages, current }: { pages: readonly PanelPage[]; current: PanelPageId }) {
  const groups: { name: string | null; items: PanelPage[] }[] = [];
  for (const p of pages) {
    const last = groups.at(-1);
    if (last && p.group !== null && last.name === p.group) last.items.push(p);
    else groups.push({ name: p.group, items: [p] });
  }
  return (
    <ul className="space-y-3">
      {groups.map((g, i) => (
        <li key={i}>
          {g.name && <p className="mb-1 px-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">{g.name}</p>}
          <ul className="space-y-0.5">
            {g.items.map((p) => (
              <li key={p.id}>
                <Link href={p.path} aria-current={p.id === current ? "page" : undefined}
                  className={cn("flex min-h-11 items-center rounded-[var(--radius-control)] px-2 text-sm hover:bg-muted md:min-h-9", p.id === current ? "bg-muted font-medium text-foreground" : "text-muted-foreground")}>
                  {p.label}
                </Link>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/** A page of the panel: breadcrumbs, the page's header, the navigation beside it and the page's own content. The
 * feedback review is listed only in the central version. */
export async function PanelShell({ current, title, sub, keepOnPhone, children }: { current: PanelPageId; title: React.ReactNode; sub?: React.ReactNode; keepOnPhone?: boolean; children: React.ReactNode }) {
  const central = hostedByCloud(await settingsInEffect());
  const pages = PANEL_PAGES.filter((p) => p.id !== "feedback" || central);
  const page = PANEL_PAGES.find((p) => p.id === current)!;
  return (
    <div className="md:grid md:grid-cols-[13rem_minmax(0,1fr)] md:gap-8">
      <nav aria-label="Installation" className="mb-4 md:mb-0">
        <details className="md:hidden">
          <summary className="flex min-h-11 cursor-pointer items-center rounded-[var(--radius-control)] border border-border px-3 text-sm">Installation: {page.label}</summary>
          <div className="mt-2"><Links pages={pages} current={current} /></div>
        </details>
        <div className="hidden md:sticky md:top-20 md:block"><Links pages={pages} current={current} /></div>
      </nav>
      <div className="min-w-0">
        <p className="mb-2 text-xs text-muted-foreground">
          <Link href="/installation" className="underline underline-offset-2">Installation</Link>
          {page.group && <> / {page.group}</>}
          {current !== "overview" && <> / <span className="text-foreground">{page.label}</span></>}
        </p>
        <PageHeader title={title} sub={sub} keepOnPhone={keepOnPhone} />
        {children}
      </div>
    </div>
  );
}
