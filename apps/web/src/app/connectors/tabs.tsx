"use client";
// The tabs of Workspace → Connections (spec 0095): Channels, Coming in and Going out, each a card of rows with a page behind each row.
// A Guest has no Coming in tab; which rows a tab holds is decided by its page. On a phone they scroll sideways inside their own row, with a fade at the edge.
// The line under the row is an inset shadow: a border with tabs pulled over it by a pixel gave the row a vertical scrollbar.
import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/connectors", label: "Channels", under: ["/connectors/apps"] },
  { href: "/connectors/coming-in", label: "Coming in", under: [] },
  { href: "/connectors/going-out", label: "Going out", under: ["/connectors/outbox", "/connectors/who-gets-what"] },
];

/** The tab row; the open page's tab is marked. */
export function ConnectorsTabs({ guest = false }: { guest?: boolean }) {
  const path = usePathname();
  const row = useRef<HTMLUListElement>(null);
  // The open tab is shown in the row, also when it is one of the last (#1125); only the row scrolls, never the page.
  useEffect(() => {
    const el = row.current?.querySelector<HTMLElement>("[aria-current=page]");
    if (el && row.current) row.current.scrollLeft = el.offsetLeft - (row.current.clientWidth - el.offsetWidth) / 2;
  }, [path]);
  return (
    <nav aria-label="Connections" className="relative -mx-4 mb-6 md:mx-0">
      <ul ref={row} className="flex gap-1 overflow-x-auto px-4 shadow-[inset_0_-1px_0_var(--border)] md:px-0">
        {TABS.filter((t) => !guest || t.href !== "/connectors/coming-in").map((t) => {
          // Every page is below /connectors, so the first tab matches itself only, plus its own pages.
          const active = path === t.href || [...(t.href === "/connectors" ? [] : [t.href]), ...t.under].some((h) => path === h || path.startsWith(h + "/"));
          return (
            <li key={t.href} className="shrink-0">
              <Link href={t.href} aria-current={active ? "page" : undefined} className={cn("flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring", active ? "border-foreground font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
      <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[var(--card)] to-transparent md:hidden" />
    </nav>
  );
}
