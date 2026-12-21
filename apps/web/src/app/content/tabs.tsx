// Content (GLOSSARY: Content). The tabs by kind of row, each with how many rows match; links, so a tab lives in the address.
// On a narrow screen the strip scrolls sideways, not the page.
import Link from "next/link";
import { cn } from "@/lib/utils";

/** One tab: its words, its count, where it goes and whether it is open. */
export type ContentTab = { label: string; count: number; href: string; active: boolean };

/** The strip of tabs. */
export function ContentTabs({ tabs }: { tabs: ContentTab[] }) {
  return (
    <nav aria-label="Kinds" className="flex overflow-x-auto border-b border-[var(--border)]">
      {tabs.map((t) => (
        <Link key={t.label} href={t.href} aria-current={t.active ? "page" : undefined} className={cn("flex h-11 shrink-0 items-center gap-1.5 border-b-2 px-3 text-sm whitespace-nowrap", t.active ? "border-[var(--foreground)] font-medium" : "border-transparent text-muted-foreground")}>
          {t.label}
          <span className="text-xs text-muted-foreground">{t.count}</span>
        </Link>
      ))}
    </nav>
  );
}
