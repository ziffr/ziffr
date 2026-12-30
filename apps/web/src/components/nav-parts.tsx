"use client";
// What the sidebar and its phone sheet share (spec 0036; GLOSSARY: Workspace, Demo Mode): the main destinations, the
// person's own pages, the Workspace list, and the phone sheet's account row.
import type { Stage } from "@ziffr/core/stage";
import { StageMark } from "@/components/stage-mark";
import Link from "next/link";
import { Fragment, useState, useTransition } from "react";
import { ArrowLeftRight, Building2, ChevronRight, LogOut, Package, Plus } from "lucide-react";
import { DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { MenuRow } from "@/components/ui/tab-bar";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { signOut, switchWorkspace } from "@/app/auth-actions";
import { switchShowcaseViewer } from "@/app/showcase/actions";
import { told } from "@/lib/action-toast";

/** A link in a menu. */
export type NavItem = { href: string; label: string };

/** Where most people spend their day. */
export const MAIN: NavItem[] = [
  // Watch and explain, present (spec 0010, spec 0013), then the numbers themselves.
  { href: "/dashboards", label: "Dashboards" },
  { href: "/schedule", label: "Schedule" },
  { href: "/decks", label: "Decks" },
  { href: "/metrics", label: "Metrics" },
  { href: "/analyze", label: "Analyze" },
];

/** The person's own pages that everyone has, the demo too, as the list of Your settings names them. My schedule has a row of its own. */
export const YOU: NavItem[] = [
  { href: "/settings/profile", label: "Profile" },
  { href: "/settings/deliveries", label: "Channels" },
  { href: "/settings/emails", label: "Emails" },
  { href: "/settings/alerts", label: "Alerts" },
  { href: "/settings/appearance", label: "Appearance" },
];

/** The signed-in person; null in the demo, where `demo` holds its controls instead. `installationAdmin` adds the
 * Installation settings to their menu (spec 0025), `plan` adds Plan and billing (Owners and Admins); the pages check again. `demo` is true where this Ziffr offers the
 * demo (the switcher does not list it: every person has a Practice Workspace; /demo still opens it). */
export type Account = { name: string; workspaces: { id: string; name: string; organisation?: string; practice?: boolean; stage?: Stage }[]; current: string; practiceMaking?: boolean; installationAdmin?: boolean; installationHref?: string; guest?: boolean; /** Switched "Developer tools" on: Developer shows in the menu. */ developer?: boolean; demo?: boolean; sendFeedback?: boolean; plan?: boolean; serverSection?: boolean; showcase?: { name: string; people: { id: string; name: string; role: string; workspace: string }[]; current: string } };

/** The Installation's page, for Installation Admins only. */
export const INSTALLATION: NavItem = { href: "/installation", label: "Installation settings" };

/** A managed server's status, backups and connections (GLOSSARY: Server Section). */
export const SERVER: NavItem = { href: "/server", label: "Server" };

/** The link to the user guide: Ziffr's own /guide, or a team's own page in a new tab (ZIFFR_USER_GUIDE_URL). */
export function GuideLink({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  const own = href.startsWith("/");
  return own
    ? <Link href={href} className={className} title="User guide">{children}</Link>
    : <a href={href} target="_blank" rel="noopener noreferrer" className={className} title="User guide">{children}</a>;
}

/** The Practice Workspace that is still being made, in a Workspace list: named, with what is going on, and not to be chosen. */
export function PracticeMakingRow() {
  return (
    <MenuRow icon={<Spinner />} disabled aria-disabled="true">
      <span className="min-w-0 text-left leading-tight"><span className="block truncate">Nordwind Demo</span><span className="block truncate text-xs text-muted-foreground">Being set up, a few moments</span></span>
    </MenuRow>
  );
}

/** The phone More sheet's Workspace row: shows the current Workspace and opens the list to switch to another, or start a new one. */
export function PhoneWorkspaceSwitch({ account }: { account: Account }) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  const here = account.workspaces.find((w) => w.id === account.current);
  const current = here?.name ?? "Workspace";
  return (
    <li>
      <MenuRow icon={<Building2 aria-hidden />} aria-expanded={open} aria-controls="more-switch" disabled={pending} onClick={() => setOpen(!open)}>
        <span className="truncate">{current}</span><StageMark stage={here?.stage} className="ml-2" /><ChevronRight aria-hidden className={cn("ml-auto transition-transform motion-reduce:transition-none", open && "rotate-90")} />
      </MenuRow>
      {open && (
        <ul id="more-switch" className="ml-5 border-l border-border pl-2">
          {account.workspaces.filter((w) => w.id !== account.current).map((w) => (
            <li key={w.id}><MenuRow icon={pending && opening === w.id ? <Spinner /> : <ArrowLeftRight aria-hidden />} disabled={pending} onClick={() => { setOpening(w.id); start(async () => { told(await switchWorkspace(w.id)); }); }}>{pending && opening === w.id ? <span role="status" className="truncate">Opening {w.name}…</span> : <><span className="truncate">{w.name}</span><StageMark stage={w.stage} className="ml-2" /></>}{w.organisation && !(pending && opening === w.id) && <span className="ml-auto truncate pl-2 text-xs text-muted-foreground">{w.organisation}</span>}</MenuRow></li>
          ))}
          {account.practiceMaking && <li><PracticeMakingRow /></li>}
          {/* A plain link: one more Workspace gets a frame without this one's names (spec 0093), so the page is loaded anew. */}
          {!account.showcase && <li><MenuRow render={<a href="/first-steps?another=1" />} icon={<Plus aria-hidden />}>New workspace</MenuRow></li>}
          {!account.showcase && !account.guest && <li><MenuRow render={<Link href="/settings/starter-kits" />} icon={<Package aria-hidden />}>Browse Starter Kits</MenuRow></li>}
        </ul>
      )}
    </li>
  );
}

/** The phone More sheet's last row: sign out, set apart by a line. */
export function PhoneSignOut({ showcase }: { showcase?: Account["showcase"] } = {}) {
  const [pending, start] = useTransition();
  // A Showcase visit has no sign-out into real accounts: its switcher between the file's people, and a way out of the visit.
  if (showcase) {
    return (
      <>
        {showcase.people.filter((p) => p.id !== showcase.current).map((p) => <li key={p.id}><MenuRow icon={<ArrowLeftRight aria-hidden />} disabled={pending} onClick={() => start(() => switchShowcaseViewer(p.id))}><span className="truncate">{p.name}</span><span className="ml-auto truncate pl-2 text-xs text-muted-foreground">{p.role}</span></MenuRow></li>)}
        <li className="mt-2 border-t border-border pt-2"><MenuRow render={<a href="/showcase/leave" />} icon={<LogOut aria-hidden />}>Leave the Showcase</MenuRow></li>
      </>
    );
  }
  return <li className="mt-2 border-t border-border pt-2"><MenuRow icon={<LogOut aria-hidden />} disabled={pending} onClick={() => start(() => signOut())}>Sign out</MenuRow></li>;
}

/** The Workspace list of a menu: pick one to switch to it; then a line before what follows. Organisation names stand above
 * their Workspaces only when the person is in more than one Organisation with a real Workspace; the Practice Workspace comes
 * last with no name above it. Nothing when there is only one Workspace. */
export function WorkspaceChoices({ account, start, onOpening }: { account: Account; start: (action: () => Promise<void>) => void; onOpening?: (name: string) => void }) {
  if (account.workspaces.length <= 1 && !account.practiceMaking) return null;
  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel>Workspace</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={account.current} onValueChange={(id) => { if (id !== account.current) { onOpening?.(account.workspaces.find((w) => w.id === id)?.name ?? ""); start(async () => { told(await switchWorkspace(String(id))); }); } }}>
          {account.workspaces.map((w, i) => (
            <Fragment key={w.id}>
              {/* The Organisation's name above its Workspaces, only for a person in more than one Organisation. */}
              {/* The Practice Workspace is a group of its own: a line sets it apart from Organisations that have a name above them. */}
              {w.practice && account.workspaces[i - 1]?.organisation && <DropdownMenuSeparator />}
              {w.organisation && w.organisation !== account.workspaces[i - 1]?.organisation && <p className="px-2 pt-2 pb-1 text-xs font-medium text-muted-foreground">{w.organisation}</p>}
              <DropdownMenuRadioItem value={w.id}>{w.name}<StageMark stage={w.stage} className="ml-auto" /></DropdownMenuRadioItem>
            </Fragment>
          ))}
        </DropdownMenuRadioGroup>
        {account.practiceMaking && <DropdownMenuItem disabled className="min-h-11"><Spinner /><span className="min-w-0 leading-tight"><span className="block truncate">Nordwind Demo</span><span className="block truncate text-xs text-muted-foreground">Being set up, a few moments</span></span></DropdownMenuItem>}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
    </>
  );
}
