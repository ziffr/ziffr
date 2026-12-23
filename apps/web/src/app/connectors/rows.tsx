// GLOSSARY: Connection. The one card of plain rows on a Connections tab, and the way back from a row's own page (spec 0095).
// Security: a row only draws what its page hands it. Each page decides by the person's role which rows exist and what a
// status says, from the same core reads as before, so a row never tells anyone more than they could see.
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

/** The card that holds a tab's rows. */
export function Rows({ children }: { children: React.ReactNode }) {
  return <ul className="stock max-w-3xl divide-y divide-border overflow-hidden rounded-[var(--radius-card)]">{children}</ul>;
}

/** One row: name, short status, chevron; `action` is a word before the chevron, `id` an anchor old links land on, `below` what sits under the row (not inside its link). */
export function Row({ href, title, status, action, id, below }: { href: string; title: string; status: string; action?: string; id?: string; below?: React.ReactNode }) {
  return (
    <li id={id}>
      <Link href={href} className="flex min-h-14 items-center gap-3 px-4 py-3 text-sm hover:bg-muted/40">
        <span className="min-w-0 flex-1 break-words"><span className="block font-medium">{title}</span><span className="block text-muted-foreground">{status}</span></span>
        {action && <span className="shrink-0 font-medium">{action}</span>}
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </Link>
      {below}
    </li>
  );
}

const BACK = {
  apps: { href: "/connectors", label: "Channels" },
  "coming-in": { href: "/connectors/coming-in", label: "Coming in" },
  "going-out": { href: "/connectors/going-out", label: "Going out" },
  messages: { href: "/connectors/going-out/messages", label: "Messages to people" },
  exports: { href: "/connectors/going-out/exports", label: "Scheduled Exports" },
};

/** A row's own page: the way back, an optional link to the other side, then the content. */
export function SubPage({ tab, also, children }: { tab: keyof typeof BACK; also?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <div className="phone-fields flex max-w-5xl flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <Link href={BACK[tab].href} className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ChevronLeft aria-hidden className="size-4" /> {BACK[tab].label}
        </Link>
        {also && <Link href={also.href} className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4">{also.label}</Link>}
      </div>
      {children}
    </div>
  );
}

/** A quiet link under a tab's card to the written steps (#2290), on the docs site. */
export function HowTo({ path, children }: { path: string; children: React.ReactNode }) {
  return <p><a href={`https://docs.ziffr.net/${path}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">{children}</a></p>;
}

/** "1 Feed", "3 Feeds". */
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
