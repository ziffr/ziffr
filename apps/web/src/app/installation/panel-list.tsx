// What the panel's lists share (spec 0066; GLOSSARY: User, Workspace): a search that is part of the page's address,
// and the way from one page of a list to the next. Plain forms and links, so they work without any script.
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** The search of a list: sends `q` to the list's own address; a new search starts at the first page. */
export function PanelSearch({ path, search, label, filters = [] }: { path: string; search: string; label: string; filters?: string[] }) {
  return (
    <form action={path} method="get" role="search" className="mb-4 flex max-w-xl flex-wrap items-end gap-2">
      <label className="min-w-0 flex-1 basis-48 text-xs text-muted-foreground">
        <span className="mb-1 block">{label}</span>
        {/* The key redraws the field when the address changes, so it never keeps an older search. */}
        <Input key={search} type="search" name="q" defaultValue={search} maxLength={100} className="w-full text-base md:text-sm" />
      </label>
      {filters.length > 0 && <input type="hidden" name="filter" value={filters.join(",")} />}
      <Button type="submit" variant="outline">Search</Button>
      {(search || filters.length > 0) && <Link href={path} className={buttonVariants({ variant: "ghost" })}>Show all</Link>}
    </form>
  );
}

/** "52 Users" and, when there is more than one page, the way between them. */
export function PanelPager({ path, noun, total, page, pages, search, filters = [] }: { path: string; noun: [string, string]; total: number; page: number; pages: number; search: string; filters?: string[] }) {
  const to = (n: number) => `${path}?${new URLSearchParams({ ...(search ? { q: search } : {}), ...(filters.length ? { filter: filters.join(",") } : {}), page: String(n) }).toString()}`;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
      <p className="text-muted-foreground">{total.toLocaleString("en-US")} {total === 1 ? noun[0] : noun[1]}{search || filters.length ? " found" : ""}{pages > 1 ? `, page ${page} of ${pages}` : ""}</p>
      {page > 1 && <Link href={to(page - 1)} className={buttonVariants({ variant: "outline", className: "min-h-11 md:min-h-0" })}>Previous</Link>}
      {page < pages && <Link href={to(page + 1)} className={buttonVariants({ variant: "outline", className: "min-h-11 md:min-h-0" })}>Next</Link>}
    </div>
  );
}

/** Filter chips above a list: each a link that turns one filter on or off and keeps the search; the chips narrow together. */
export function PanelFilters({ path, search, chips, on }: { path: string; search: string; chips: { id: string; label: string }[]; on: string[] }) {
  const to = (next: string[]) => { const q = new URLSearchParams({ ...(search ? { q: search } : {}), ...(next.length ? { filter: next.join(",") } : {}) }).toString(); return q ? `${path}?${q}` : path; };
  return (
    <div role="group" aria-label="Filters" className="mb-3 flex flex-wrap items-center gap-2">
      {chips.map((c) => {
        const active = on.includes(c.id);
        return (
          <Link key={c.id} href={to(active ? on.filter((x) => x !== c.id) : [...on, c.id])} aria-pressed={active}
            className={`inline-flex min-h-11 items-center rounded-full border px-3 text-sm md:min-h-8 ${active ? "border-foreground bg-foreground text-background" : "border-border hover:bg-muted"}`}>
            {c.label}
          </Link>
        );
      })}
    </div>
  );
}

/** The one badge of the panel: a word in a frame, never a colour alone. `alert` for what needs a look (blocked, ended),
 * `good` for what runs, `neutral` for the rest; `strong` is the older way to say `alert`. */
export function PanelBadge({ children, tone = "neutral", strong }: { children: React.ReactNode; tone?: "neutral" | "alert" | "good"; strong?: boolean }) {
  const t = strong ? "alert" : tone;
  const look = t === "alert" ? "border-destructive font-medium text-destructive" : t === "good" ? "border-foreground/40 font-medium text-foreground" : "border-[var(--border)] text-[var(--foreground)]";
  return <span className={`inline-flex items-center whitespace-nowrap rounded-[var(--radius-control)] border px-1.5 text-xs ${look}`}>{children}</span>;
}

/** How a User stands, in the words every page of the panel uses for it. */
export const USER_STATUS = {
  active: { label: "Active", tone: "good" }, blocked: { label: "Blocked", tone: "alert" }, never_signed_in: { label: "Never signed in", tone: "neutral" },
} as const;

/** Where a Workspace stands, in the words every page of the panel uses for it. */
export const WORKSPACE_KIND = { workspace: "Workspace", size: "Plan", trial: "Trial", trial_ended: "Trial ended", closed: "Closed" } as const;

/** People by Role in a few words, "2 Owner, 1 Member", or "None". */
export function RoleCounts({ roles }: { roles: { owner: number; admin: number; member: number; guest: number } }) {
  const parts = ([["owner", "Owner"], ["admin", "Admin"], ["member", "Member"], ["guest", "Guest"]] as const).filter(([k]) => roles[k] > 0).map(([k, w]) => `${roles[k]} ${w}`);
  return <span className="fig whitespace-nowrap">{parts.length ? parts.join(", ") : "None"}</span>;
}

/** The date alone, the same on the server and in the browser, never broken across two lines. */
export const PanelDay = ({ iso }: { iso: string }) => <span className="whitespace-nowrap">{iso.slice(0, 10)}</span>;
