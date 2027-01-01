"use client";
// Your settings as one short list (spec profile-short-list): a row per matter with its current value, and that matter's
// form in a Slide-over. The open panel is the address's #hash, so links such as #spreadsheet-links open it and the
// browser's Back closes it. Rows and panels are decided by the page; this only lays out what it is given.
import { useRef, useSyncExternalStore, useTransition } from "react";
import { ChevronRight, LogOut } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { signOut } from "@/app/auth-actions";
import { cn } from "@/lib/utils";

/** One matter. A row without `panel` is read-only. */
export type SettingsRow = {
  /** The address's #hash that opens the panel. */
  id: string;
  label: string;
  /** What it is set to now. */
  value?: React.ReactNode;
  /** A line under the label, on the page itself. */
  hint?: string;
  panel?: {
    title?: string;
    description?: string;
    content: React.ReactNode;
    /** The content's one heading says what the panel's title already says. */
    hideHeading?: boolean;
  };
};

// The Navigation API also tells of a hash set by the app's own router, which fires no event of its own.
const subscribe = (changed: () => void) => {
  const nav = (window as { navigation?: EventTarget }).navigation;
  window.addEventListener("hashchange", changed);
  window.addEventListener("popstate", changed);
  nav?.addEventListener("currententrychange", changed);
  return () => {
    window.removeEventListener("hashchange", changed);
    window.removeEventListener("popstate", changed);
    nav?.removeEventListener("currententrychange", changed);
  };
};
const hash = () => window.location.hash.slice(1);
const noHash = () => "";

// The forms come with their own cards and headings; in a panel they are flat.
const FLAT = "[&_[data-slot=card]]:overflow-visible [&_[data-slot=card]]:bg-transparent [&_[data-slot=card]]:py-0 [&_[data-slot=card]]:shadow-none [&_[data-slot=card]]:[border:0] [&_[data-slot=card-header]]:px-0 [&_[data-slot=card-content]]:px-0 [&_[data-slot=card-footer]]:border-0 [&_[data-slot=card-footer]]:bg-transparent [&_[data-slot=card-footer]]:p-0";

/** The groups of rows, the panel, and under them signing out and deleting the account. */
export function SettingsList({ groups, remove, demo }: { groups: { title: string; rows: SettingsRow[] }[]; remove: SettingsRow | null; demo: boolean }) {
  const open = useSyncExternalStore(subscribe, hash, noHash);
  const [pending, start] = useTransition();
  // Whether the open panel added a history entry: closing then goes back, and a panel reached by a link does not.
  const pushed = useRef(false);
  const all = [...groups.flatMap((g) => g.rows), ...(remove ? [remove] : [])];
  const row = all.find((r) => r.id === open && r.panel) ?? null;
  // The last one shown stays drawn while the Slide-over slides out.
  const last = useRef<SettingsRow | null>(null);
  if (row) last.current = row;
  const shown = row ?? last.current;
  const changed = () => window.dispatchEvent(new HashChangeEvent("hashchange"));
  const show = (id: string) => {
    pushed.current = true;
    window.history.pushState(null, "", `#${id}`);
    changed();
  };
  const close = () => {
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      changed();
    }
  };
  return (
    <>
      {groups.filter((g) => g.rows.length > 0).map((g) => (
        <section key={g.title} aria-label={g.title} className="min-w-0">
          <h2 className="mb-1 text-sm font-medium text-muted-foreground">{g.title}</h2>
          <ul className="divide-y divide-border overflow-hidden rounded-[var(--radius-card)] bg-card card-edge">
            {g.rows.map((r) => {
              const body = (
                <>
                  <span className="min-w-0 flex-1 basis-40">
                    <span className="block font-medium">{r.label}</span>
                    {r.hint && <span className="block text-muted-foreground">{r.hint}</span>}
                  </span>
                  <span className="ml-auto flex min-w-0 items-center gap-2 text-muted-foreground [overflow-wrap:anywhere]">{r.value}{r.panel && <ChevronRight aria-hidden className="size-4 shrink-0" />}</span>
                </>
              );
              const line = "flex min-h-12 w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-left text-sm";
              return (
                <li key={r.id}>
                  {r.panel ? (
                    <button type="button" id={`row-${r.id}`} aria-haspopup="dialog" aria-expanded={row?.id === r.id} onClick={() => show(r.id)} className={cn(line, "hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-expanded:bg-muted")}>{body}</button>
                  ) : (
                    <div className={line}>{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {demo ? (
          <a href="/demo/leave" className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}><LogOut aria-hidden /> Leave the demo</a>
        ) : (
          <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => start(() => signOut())}><LogOut aria-hidden /> Sign out</Button>
        )}
        {remove && (
          <Button type="button" variant="link" id={`row-${remove.id}`} aria-haspopup="dialog" className="min-h-11 text-muted-foreground" onClick={() => show(remove.id)}>{remove.label}…</Button>
        )}
      </div>

      <Sheet open={row !== null} onOpenChange={(o) => { if (!o) close(); }}>
        {shown?.panel && (
          // Reached by a link or by the search, there is no button to give focus back to: it goes to the panel's row.
          <SheetContent className="max-sm:max-w-none" finalFocus={() => document.getElementById(`row-${shown.id}`)}>
            <SheetHeader>
              <SheetTitle>{shown.panel.title ?? shown.label}</SheetTitle>
              {shown.panel.description && <SheetDescription>{shown.panel.description}</SheetDescription>}
            </SheetHeader>
            <div key={shown.id} className={cn("phone-fields flex min-w-0 flex-col gap-6 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]", FLAT, shown.panel.hideHeading && "[&_[data-slot=card-header]_h2]:sr-only")}>
              {shown.panel.content}
            </div>
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}
