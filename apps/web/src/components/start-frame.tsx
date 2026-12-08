"use client";
// The app frame before a Workspace exists (spec 0093; GLOSSARY: First Steps, Workspace): the same sidebar and tab bar
// as app-shell.tsx, with every entry visible and inactive. Someone starting one more Workspace gets it too. It is given
// nothing of any Workspace, only the person's own id and address, so nothing of another Workspace shows beside the new
// one. Its links are plain ones, because the root layout draws a different frame for the pages they lead to.
import { useState, useTransition } from "react";
import { Building2, CalendarClock, ChevronsUpDown, CircleHelp, Download, FlaskConical, Hash, House, LayoutDashboard, LogOut, MoreHorizontal, Presentation, Search } from "lucide-react";
import { signOut } from "@/app/auth-actions";
import { draftKey, dropDraft } from "@/app/first-steps/draft";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarHeader, SidebarInset, SidebarItem, SidebarProvider, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { MenuRow, TabBar, TabBarItem } from "@/components/ui/tab-bar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Wordmark } from "@/components/wordmark";
import { useNewWorkspaceName } from "@/lib/new-workspace-name";
import { cn } from "@/lib/utils";

const NOT_YET = "disabled:cursor-default disabled:opacity-60 disabled:hover:bg-transparent";

const SCHEDULE = { label: "Schedule", icon: <CalendarClock aria-hidden /> };
const DECKS = { label: "Decks", icon: <Presentation aria-hidden /> };
const ANALYZE = { label: "Analyze", icon: <FlaskConical aria-hidden /> };
const ENTRIES = [
  { label: "Dashboards", icon: <LayoutDashboard aria-hidden /> },
  { label: "Metrics", icon: <Hash aria-hidden /> },
  SCHEDULE,
  DECKS,
  ANALYZE,
  { label: "Workspace", icon: <Building2 aria-hidden /> },
];

type Person = {
  /** For the answers this browser keeps. */
  id: string;
  email: string;
};

/** The frame: sidebar and page card, and on a phone the tab bar with More. */
export function StartFrame({ person, guide, collapsed, banners, children }: { person: Person; guide: string; collapsed: boolean; banners?: React.ReactNode; children: React.ReactNode }) {
  const [more, setMore] = useState(false);
  const [pending, start] = useTransition();
  // Signing out forgets the answers this browser kept (spec 0067).
  const leave = () => {
    dropDraft(draftKey(person.id, null));
    start(() => signOut());
  };
  const own = { email: person.email, guide, pending, onSignOut: leave };
  return (
    <TooltipProvider delay={300}>
      <SidebarProvider defaultCollapsed={collapsed}>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm">Skip to the page</a>
        <Sidebar aria-label="Sidebar">
          <SidebarHeader>
            <Brand />
            <Place />
            <SidebarItem icon={<Search aria-hidden />} label="Search" disabled className={cn("border border-sidebar-border", NOT_YET)} />
          </SidebarHeader>
          <SidebarContent>
            <nav aria-label="Main" className="flex flex-col gap-3">
              <SidebarGroup>
                <SidebarItem icon={<House aria-hidden />} label="Home" active disabled className="disabled:cursor-default" />
                {ENTRIES.map((e) => <SidebarItem key={e.label} icon={e.icon} label={e.label} disabled className={NOT_YET} />)}
              </SidebarGroup>
            </nav>
          </SidebarContent>
          <SidebarFooter>
            <SidebarItem render={<a href={guide} target="_blank" rel="noopener noreferrer" />} icon={<CircleHelp aria-hidden />} label="Help" tooltip="Help: the user guide" />
            <PersonMenu {...own} />
          </SidebarFooter>
        </Sidebar>
        <SidebarInset>
          <header className="flex min-h-13 items-center gap-x-3 px-4 max-md:border-b max-md:border-border md:min-h-12 md:px-3">
            <SidebarTrigger className="hidden md:flex" />
            <span className="flex md:hidden"><Wordmark /></span>
          </header>
          {banners}
          <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 pt-4 pb-24 sm:px-6 md:pt-2 md:pb-10">{children}</main>
        </SidebarInset>
        <TabBar aria-label="Tabs">
          <TabBarItem icon={<House aria-hidden />} label="Home" active disabled />
          <TabBarItem icon={<LayoutDashboard aria-hidden />} label="Dashboards" disabled className="opacity-60" />
          <TabBarItem icon={<Hash aria-hidden />} label="Metrics" disabled className="opacity-60" />
          <TabBarItem icon={<Search aria-hidden />} label="Search" disabled className="opacity-60" />
          <TabBarItem icon={<MoreHorizontal aria-hidden />} label="More" aria-haspopup="dialog" selected={more} onClick={() => setMore(true)} />
        </TabBar>
        <Sheet open={more} onOpenChange={setMore}>
          <SheetContent side="bottom" className="overflow-y-auto pb-[env(safe-area-inset-bottom)] md:hidden">
            <SheetHeader><SheetTitle>More</SheetTitle></SheetHeader>
            <MoreRows {...own} />
          </SheetContent>
        </Sheet>
      </SidebarProvider>
    </TooltipProvider>
  );
}

function Brand() {
  const { collapsed } = useSidebar();
  return <span className={cn("flex h-9 shrink-0 items-center px-1.5 text-sidebar-foreground", collapsed && "justify-center px-0")}><Wordmark ground="sidebar" markOnly={collapsed} /></span>;
}

// Where the Workspace's name and switcher stand once there is one.
function Place() {
  const { collapsed } = useSidebar();
  const name = useNewWorkspaceName() || "Your workspace";
  return (
    <div title={name} className={cn("flex h-10 w-full items-center gap-2 px-1.5", collapsed && "justify-center px-0")}>
      <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-md bg-sidebar-primary text-xs font-semibold text-sidebar-primary-foreground">{name[0]?.toUpperCase()}</span>
      <span className={cn("min-w-0 flex-1 truncate text-[13px] font-medium", collapsed && "sr-only")}>{name}</span>
    </div>
  );
}

type Own = { email: string; guide: string; pending: boolean; onSignOut: () => void };

function PersonMenu({ email, pending, onSignOut }: Own) {
  const { collapsed } = useSidebar();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger disabled={pending} title={email} className={cn("flex h-9 w-full items-center gap-2 rounded-md px-1.5 text-[13px] outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring", collapsed && "justify-center px-0")}>
        <span aria-hidden className="stock flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold">{email[0]?.toUpperCase()}</span>
        <span className={cn("min-w-0 flex-1 truncate text-left font-medium", collapsed && "sr-only")}>{email}</span>
        {!collapsed && <ChevronsUpDown aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side={collapsed ? "right" : "top"} className="w-56">
        <DropdownMenuGroup>
          {/* Someone without a Workspace has no profile page to download their data from. */}
          <DropdownMenuItem render={<a href="/my-data" />}><Download aria-hidden /> Download my data</DropdownMenuItem>
          <DropdownMenuItem onClick={onSignOut}><LogOut aria-hidden /> Sign out</DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MoreRows({ email, guide, pending, onSignOut }: Own) {
  const name = useNewWorkspaceName() || "Your workspace";
  const row = (e: { label: string; icon: React.ReactNode }) => <li key={e.label}><MenuRow icon={e.icon} disabled className="disabled:opacity-60">{e.label}</MenuRow></li>;
  return (
    <div className="px-2 pb-3">
      <ul>
        {[SCHEDULE, DECKS, ANALYZE].map(row)}
        <li><MenuRow icon={<Building2 aria-hidden />} disabled className="disabled:opacity-60"><span className="truncate">{name}</span></MenuRow></li>
        <li><MenuRow render={<a href={guide} target="_blank" rel="noopener noreferrer" />} icon={<CircleHelp aria-hidden />}>Help</MenuRow></li>
      </ul>
      <h2 className="mt-3 truncate px-2 pb-1 text-xs font-medium text-muted-foreground">{email}</h2>
      <ul>
        <li><MenuRow render={<a href="/my-data" />} icon={<Download aria-hidden />}>Download my data</MenuRow></li>
        <li><MenuRow icon={<LogOut aria-hidden />} disabled={pending} onClick={onSignOut}>Sign out</MenuRow></li>
      </ul>
    </div>
  );
}
