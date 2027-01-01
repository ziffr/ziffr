"use client";
// The app frame of the layout preview (docs/specs/0036-app-layout.md; GLOSSARY: Workspace, Action, Demo Mode): a
// sidebar that collapses to icons, the page as a raised card, ⌘K search in the sidebar, and a tab bar on phones.
// It is the only layout of the app.
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Fragment, Suspense, use, useEffect, useRef, useState, useTransition } from "react";
import { Activity, BarChart3, CreditCard, Blocks, UserRound, Building2, CalendarClock, ChevronRight, ChevronsUpDown, CircleArrowUp, CircleHelp, Code2, FlaskConical, Hash, House, LayoutDashboard, LogOut, MoreHorizontal, Package, Plug, Plus, Presentation, ScrollText, Search, Settings2, ShieldCheck, Users, Workflow, Server } from "lucide-react";
import { forGuest } from "@/lib/guest-menu";
import { AppearanceMenuGroup, PhoneAppearance } from "@/components/appearance-menu";
import { INSTALLATION, MAIN, SERVER, PhoneSignOut, PhoneWorkspaceSwitch, WorkspaceChoices, YOU, type Account, type NavItem } from "@/components/nav-parts";
import { PinnedDashboards, type Pinned } from "@/components/pinned-dashboards";
import { useShownPins } from "@/components/demo-visit-prefs";
import { KitSidebarMenu, KitSidebarProvider } from "@/components/kit-sidebar";
import { SettingsNav } from "@/components/settings-nav";
import { inSettings, onPage, type TreeLink } from "@/lib/settings-links";
import { OPEN_SEARCH, SearchDialog } from "@/components/search-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SlideOverProvider, useSlideOver } from "@/components/slide-over-host";
import { FeedbackPanel } from "@/components/feedback-panel";
import { useOpenPanel, writePanel } from "@/lib/panel-param";
import { GuideProvider, HelpButton, useOpenHelp } from "@/components/help-panel";
import { SetupOpener, SetupProvider, type SetupState } from "@/components/setup-panel";
import { Spinner } from "@/components/ui/spinner";
import { useRefreshWhile } from "@/components/practice-setting-up";
import { Wordmark } from "@/components/wordmark";
import { StageMark } from "@/components/stage-mark";
import { PageTrail, TrailProvider } from "@/components/page-trail";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarHeader, SidebarInset, SidebarItem, SidebarProvider, SidebarTrigger, useSidebar } from "@/components/ui/sidebar";
import { UpdateDialog, UpdateSidebarItem, UPDATE_LABEL } from "@/components/update-notice";
import type { UpdateNotice } from "@ziffr/core/update-check";
import { TooltipProvider } from "@/components/ui/tooltip";
import { signOut } from "@/app/auth-actions";
import { setViewer } from "@/app/actions";
import { switchShowcaseViewer } from "@/app/showcase/actions";
import type { Profile } from "@ziffr/core/types";
import { FIRST_STEPS_PATH } from "@ziffr/core/first-steps-screens";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { MenuRow, TabBar, TabBarItem } from "@/components/ui/tab-bar";
import { PhoneMenuProvider, usePhoneMenu } from "@/components/phone-menu";
import { PhoneUpgrade, SidebarUpgrade } from "@/components/upgrade-box";
import type { UpgradeOffer } from "@ziffr/core/upgrade-offer";

/** An icon for each page; anything not listed gets the settings icon. */
const ICONS: Record<string, React.ReactNode> = {
  "/dashboards": <LayoutDashboard aria-hidden />,
  "/decks": <Presentation aria-hidden />,
  "/metrics": <Hash aria-hidden />,
  "/analyze": <FlaskConical aria-hidden />,
  "/settings/workspace": <Settings2 aria-hidden />,
  "/schedule": <CalendarClock aria-hidden />,
  "/team": <Users aria-hidden />,
  "/connectors": <Plug aria-hidden />,
  "/workflows": <Workflow aria-hidden />,
  "/settings/starter-kits": <Package aria-hidden />,
  "/changes": <Activity aria-hidden />,
  "/settings/usage": <BarChart3 aria-hidden />,
  "/settings/plan": <CreditCard aria-hidden />,
  "/audit": <ScrollText aria-hidden />,
  "/installation": <ShieldCheck aria-hidden />,
  "/server": <Server aria-hidden />,
};

/** The pages of Your settings: what everyone has, Connected assistants, and Access Keys and Webhooks (specs 0037 and 0095:
 * Owners, Admins and Members, not Guests). The demo has only the first part (#528): the rest connects to real Workspaces only. */
const yourPages = (account: Account | null): NavItem[] =>
  account?.showcase ? [] : account ? [...YOU, { href: "/settings/assistants", label: "Connected assistants" }, ...(account.guest ? [] : [{ href: "/settings/keys", label: "Access Keys" }, { href: "/settings/your-webhooks", label: "Webhooks" }])] : YOU;

/** Plan and billing (GLOSSARY: Plan, Billing Owner) is the person's, not the Workspace's: for an Owner or Admin. */
const PLAN: NavItem = { href: "/settings/plan", label: "Plan and billing" };

/** The top rows after Home, in the sidebar's order (spec 0080): Schedule sits between Metrics and Decks, without a count. */
const TOP_ORDER = ["/dashboards", "/metrics", "/schedule", "/decks", "/analyze"];

/** Starter Kits' own entry under Analyze (spec 0072; GLOSSARY: Starter Kit), for those the layout names (`packsInSidebar`). */
const KITS: TreeLink = { href: "/settings/starter-kits", label: "Starter Kits" };

/** Whether `path` is on the page `href` or below it. */
function isOn(path: string, href: string) {
  return path === href || path.startsWith(href + "/");
}

/** Whether Home is the marked place: on Home, on First Steps, which is where an unfinished start leads, and on a Pack's
 * set-up begun there (spec 0093). */
function useIsHome() {
  const path = usePathname();
  const fromFirstSteps = useSearchParams()?.get("from") === "first-steps";
  return path === "/" || path === FIRST_STEPS_PATH || (fromFirstSteps && path.startsWith("/use-pack/"));
}

/** The Schedule's words for a row or tab: its number counts only what is waiting for the person. */
const waitingWords = (n: number) => (n > 0 ? `Schedule, ${n} waiting for you` : "Schedule");


/** The tapped destination marks itself at once, before the server answers: `go` notes the tap, `on` says whether a row looks
 * current (the tapped row, and no other, until the page changes). */
function usePressed(path: string) {
  const [tapped, setTapped] = useState<{ href: string; from: string } | null>(null);
  const waiting = tapped !== null && tapped.from === path ? tapped.href : null;
  return { go: (href: string) => setTapped({ href, from: path }), on: (href: string, current: boolean) => (waiting === null ? current : waiting === href) };
}

/** The count of what waits for the person, read apart from the page: until it arrives the row shows without a number. */
function WaitingCount({ due, children }: { due: number | Promise<number>; children: (n: number) => React.ReactNode }) {
  return typeof due === "number" ? <>{children(due)}</> : <Suspense fallback={children(0)}><Resolved due={due}>{children}</Resolved></Suspense>;
}
function Resolved({ due, children }: { due: Promise<number>; children: (n: number) => React.ReactNode }) {
  return <>{children(use(due))}</>;
}

/** The whole frame. `demo` holds the demo's controls, `banners` the notes that sit above every page. `phoneBlock` is the server's
 * reading of the request (spec 0055): where it is on and the viewer is a phone, menus list only phone pages. */
export function AppShell(props: React.ComponentProps<typeof Shell> & { phoneBlock?: { on: boolean; phone: boolean } }) {
  const { phoneBlock = { on: false, phone: false }, ...rest } = props;
  return <PhoneMenuProvider on={phoneBlock.on} serverPhone={phoneBlock.phone}><Shell {...rest} /></PhoneMenuProvider>;
}

function Shell({ kits = false, workspace, settings, pinned: pinnedByServer, due, dashboardsHref = "/dashboards", account, guide, demo, people, banners, collapsed, setup = { applies: false, shown: false }, upgrade: offered, brand = null, update = null, children }: { kits?: boolean; update?: UpdateNotice | null; brand?: { name: string; logo: string | null } | null; workspace: TreeLink[]; settings: { label: string; links: TreeLink[] }[]; pinned: Pinned[]; due: number | Promise<number>; dashboardsHref?: string; account: Account | null; guide: string; demo?: React.ReactNode; people?: { profiles: Profile[]; current: string }; banners?: React.ReactNode; collapsed: boolean; setup?: SetupState; upgrade?: UpgradeOffer | null; children: React.ReactNode }) {
  const path = usePathname();
  // First Steps keeps every word about the trial for its last screen.
  const upgrade = path === FIRST_STEPS_PATH ? null : offered;
  const home = useIsHome();
  const { on, go } = usePressed(path);
  const phone = usePhoneMenu();
  // The update message is opened from the sidebar or from More, and stands outside both.
  const [updateOpen, setUpdateOpen] = useState(false);
  // Where visitors may change the demo, the pins are this visit's own (demo-visit-prefs.tsx); else what the server sent.
  const pinned: Pinned[] = useShownPins(pinnedByServer);
  // The list beside the person's own pages; a phone with the block on lists only what it reaches (spec 0055).
  const yours = phone.list(account || people ? yourPages(account) : []);
  const stage = account?.workspaces.find((w) => w.id === account.current)?.stage;
  return (
    <TooltipProvider delay={300}>
      <SetupProvider value={setup}>
      <SlideOverProvider>
      <TrailProvider>
      <GuideProvider value={guide}>
      <SetupOpener />
      <SidebarProvider defaultCollapsed={collapsed}>
      <KitSidebarProvider>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm">Skip to the page</a>
        <ShellSearch account={account} />
        <ShellSidebar kits={path === "/settings/starter-kits"}>
          <SidebarHeader>
            <SidebarBrand />
            <OffKitList kits={path === "/settings/starter-kits"}>
            <WorkspaceSwitcher account={account} logo={brand?.logo ?? null} />
            <SidebarItem icon={<Search aria-hidden />} label="Search" tooltip="Search (Ctrl+K)" onClick={() => window.dispatchEvent(new Event(OPEN_SEARCH))} aria-keyshortcuts="Control+K Meta+K" className="border border-sidebar-border" hintOnly badge={<kbd className="font-sans text-xs text-muted-foreground">⌘K</kbd>} />
            </OffKitList>
          </SidebarHeader>
          <SidebarContent>
            <OffKitList kits={path === "/settings/starter-kits"} instead={<KitSidebarMenu back={kits ? "/" : workspace[0]?.href ?? "/"} label={kits ? "Home" : "Workspace"} />}>
            <nav aria-label="Main" className="flex flex-col gap-3">
              <SidebarGroup>
                <WaitingCount due={due}>{(n) => (
                  <>
                    {/* A Guest has no Home, Metrics or Analyze, and Schedule only while something waits (#3086). */}
                    {!account?.guest && <SidebarItem render={<Link href="/" onClick={() => go("/")} />} icon={<House aria-hidden />} label="Home" active={on("/", home)} />}
                    {forGuest(phone.list(TOP_ORDER.map((href) => MAIN.find((l) => l.href === href)!)), account?.guest, n).map((l) => (
                      <Fragment key={l.href}>
                        {/* On a pinned dashboard the pin is marked, not Dashboards as well. */}
                        <SidebarItem render={<Link href={l.href === "/dashboards" ? dashboardsHref : l.href} onClick={() => go(l.href === "/dashboards" ? dashboardsHref : l.href)} />} icon={ICONS[l.href]} label={l.label} {...(l.href === "/schedule" && n > 0 ? { badge: n, tooltip: waitingWords(n), "aria-label": waitingWords(n) } : {})} active={on(l.href === "/dashboards" ? dashboardsHref : l.href, (isOn(path, l.href) || (l.href === "/schedule" && path.startsWith("/actions"))) && !(l.href === "/dashboards" && pinned.some((p) => path === `/dashboards/${p.id}`)))} />
                        {l.href === "/dashboards" && <PinnedDashboards pinned={pinned} path={path} demo={Boolean(people)} />}
                      </Fragment>
                    ))}
                  </>
                )}</WaitingCount>
              </SidebarGroup>
              <WorkspaceGroup workspace={phone.list(workspace)} settings={settings.map((g) => ({ ...g, links: phone.list(g.links) })).filter((g) => g.links.length > 0)} path={path} />
            </nav>
            </OffKitList>
          </SidebarContent>
          <SidebarFooter>
            {upgrade && <SidebarUpgradeBox offer={upgrade} />}
            {update && <UpdateSidebarItem onOpen={() => setUpdateOpen(true)} />}
            {/* Starter Kits belong to no one Workspace: at the foot, apart from what is in this one. */}
            {kits && phone.list([KITS]).length > 0 && (
              <div className="mb-1 border-y border-sidebar-border py-1">
                <SidebarItem render={<Link href={KITS.href} onClick={() => go(KITS.href)} />} icon={ICONS[KITS.href]} label={KITS.label} active={on(KITS.href, isOn(path, KITS.href))} />
              </div>
            )}
            <HelpSidebarItem guide={guide} />
            {account?.developer && <SidebarItem render={<Link href="/developer-tools" onClick={() => go("/developer-tools")} />} icon={<Code2 aria-hidden />} label="Developer" active={on("/developer-tools", isOn(path, "/developer-tools"))} />}
            {account && <UserMenu account={account} />}
            {people && <DemoMenu people={people} />}
          </SidebarFooter>
        </ShellSidebar>
        <SidebarInset>
          <header className="flex min-h-13 flex-wrap items-center gap-x-3 gap-y-1 px-4 max-md:border-b max-md:border-border md:min-h-12 md:px-3">
            <SidebarTrigger className="hidden md:flex" />
            <Link href="/" className="inline-flex min-h-11 min-w-11 items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"><Wordmark /></Link>
            {brand?.logo && <WorkspaceLogo src={brand.logo} name={brand.name} className="h-8 max-w-[9rem] md:hidden" />}
            {/* The demo's controls live in the sidebar footer like the signed-in menu; phones have no sidebar, so they keep this row. */}
            {demo && <div className="ml-auto flex items-center md:hidden">{demo}</div>}
            {/* Help opens in the side panel: for this screen from here, at the list of chapters from the sidebar's Help entry. */}
            {/* A phone has no sidebar and Schedule has Search's old tab, so Search stands here. */}
            <Button type="button" variant="ghost" size="icon" aria-label="Search" aria-haspopup="dialog" className={cn("size-11 md:hidden", !demo && "ml-auto")} onClick={() => window.dispatchEvent(new Event(OPEN_SEARCH))}><Search aria-hidden className="size-5" /></Button>
            {/* On a phone the Workspace switcher takes the "?" place (Help is in More); the demo has no Workspaces and keeps the "?". */}
            {account ? <PhoneWorkspaceMenu account={account} /> : <HelpButton guide={guide} className="md:ml-auto" />}
            {account && <HelpButton guide={guide} className="max-md:hidden md:ml-auto" />}
          </header>
          {banners}
          <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 pt-4 pb-24 sm:px-6 md:pt-2 md:pb-10">
            {/* The one trail and Back button of every page (nothing on Home); pages draw none of their own. */}
            {/* The Workspace's Stage at the top of every page (spec 0136). */}
            {stage && <p className="hidden justify-end md:mb-1 md:flex"><StageMark stage={stage} /></p>}
            <PageTrail nav={{ workspace, settings, yours: account || people ? yourPages(account) : [] }} />
            {/* The Settings page's own grouped list, or the list of Your settings; the pages of the Workspace group carry none. */}
            {path === "/settings/starter-kits" && inSettings(path, settings) ? (
              // The Starter Kits list has its own sidebar, so no second column; a phone keeps the Section choice.
              <div className="space-y-6"><div className="md:hidden"><SettingsNav groups={settings} /></div><div className="phone-fields min-w-0">{children}</div></div>
            ) : inSettings(path, settings) ? (
              // The Appearance editors take the whole width: the trail and Back still lead to the other settings.
              path === "/settings/appearance" ? <div className="phone-fields">{children}</div> : (
                <div className="grid gap-8 md:grid-cols-[12rem_minmax(0,1fr)]">
                  <SettingsNav groups={settings} />
                  <div className="phone-fields min-w-0">{children}</div>
                </div>
              )
            ) : yours.some((l) => onPage(path, l.href)) ? (
              <div className="grid gap-8 md:grid-cols-[12rem_minmax(0,1fr)]">
                <SettingsNav name="Your settings" groups={[{ label: "", links: yours }]} />
                <div className="phone-fields min-w-0">{children}</div>
              </div>
            ) : path.startsWith("/settings/") ? <div className="phone-fields">{children}</div> : children}
          </main>
        </SidebarInset>
        <PhoneTabs kits={kits} due={due} dashboardsHref={dashboardsHref} pinned={pinned} workspace={phone.list(workspace)} account={account} guide={guide} demoPages={Boolean(people)} upgrade={upgrade} onUpdate={update ? () => setUpdateOpen(true) : undefined} />
        {update && <UpdateDialog update={update} open={updateOpen} onOpenChange={setUpdateOpen} />}
      </KitSidebarProvider>
      </SidebarProvider>
      </GuideProvider>
      </TrailProvider>
      </SlideOverProvider>
      </SetupProvider>
    </TooltipProvider>
  );
}

/** The sidebar, a little wider on the Starter Kits list, where it holds the filters. */
function ShellSidebar({ kits, children }: { kits: boolean; children: React.ReactNode }) {
  const { collapsed } = useSidebar();
  return <Sidebar aria-label="Sidebar" className={cn(kits && !collapsed && "w-62 [color-scheme:dark] [&_[data-slot=sidebar-content]]:[scrollbar-color:var(--sidebar-border)_transparent] [&_[data-slot=sidebar-content]]:[scrollbar-width:thin]")}>{children}</Sidebar>;
}

/** The usual menu, which the Starter Kits list replaces with its own; a sidebar shrunk to icons keeps the menu. */
function OffKitList({ kits, instead = null, children }: { kits: boolean; instead?: React.ReactNode; children: React.ReactNode }) {
  const { collapsed } = useSidebar();
  return <>{kits && !collapsed ? instead : children}</>;
}

/** The upgrade box, which needs to know whether the sidebar is shrunk to icons. */
function SidebarUpgradeBox({ offer }: { offer: UpgradeOffer }) {
  const { collapsed } = useSidebar();
  return <SidebarUpgrade offer={offer} collapsed={collapsed} />;
}

/** The sidebar's Help entry: opens the side panel at the list of chapters (the one for this screen on top), instead of leaving for the guide. */
function HelpSidebarItem({ guide }: { guide: string }) {
  const openHelp = useOpenHelp(guide);
  return <SidebarItem icon={<CircleHelp aria-hidden />} label="Help" tooltip="Help: the user guide" aria-haspopup="dialog" onClick={() => openHelp("contents")} />;
}

/** The search inside the sidebar frame, which can toggle the sidebar. */
function ShellSearch({ account }: { account: Account | null }) {
  const { toggle } = useSidebar();
  return <SearchDialog hideButton account={account} toggleSidebar={toggle} />;
}

/** The Workspace's own pages: one row that opens the list, closed unless the current page is in it (up to a dozen
 * rows would read like an admin panel). With the sidebar shrunk to icons it is one icon to the first page. */
function WorkspaceGroup({ workspace, settings, path }: { workspace: TreeLink[]; settings: { links: TreeLink[] }[]; path: string }) {
  const { collapsed } = useSidebar();
  const inSettingsPage = inSettings(path, settings);
  const rowOn = (l: TreeLink) => (l.label === "Settings" ? inSettingsPage && !workspace.some((o) => o.href !== l.href && onPage(path, o.href)) : onPage(path, l.href));
  const inside = workspace.some(rowOn);
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? inside;
  if (!workspace.length) return null;
  if (collapsed) return <SidebarGroup><SidebarItem render={<Link href={workspace[0].href} />} icon={<Building2 aria-hidden />} label="Workspace" active={inside} /></SidebarGroup>;
  return (
    <SidebarGroup>
      <SidebarItem icon={<Building2 aria-hidden />} label="Workspace" aria-expanded={open} aria-controls="workspace-pages" onClick={() => setChosen(!open)} active={inside && !open}>
        <ChevronRight aria-hidden className={cn("ml-auto !size-3.5 transition-transform motion-reduce:transition-none", open && "rotate-90")} />
      </SidebarItem>
      {open && (
        <div id="workspace-pages" className="ml-3.5 flex flex-col gap-0.5 border-l border-sidebar-border pl-1.5">
          {workspace.map((l) => <SidebarItem key={l.href} render={<Link href={l.href} />} icon={ICONS[l.href] ?? <Blocks aria-hidden />} label={l.label} active={rowOn(l)} />)}
        </div>
      )}
    </SidebarGroup>
  );
}

/** The wordmark above everything in the sidebar, a way Home; with the sidebar shrunk to icons only the mark is left. */
function SidebarBrand() {
  const { collapsed } = useSidebar();
  return (
    <Link href="/" className={cn("flex h-9 shrink-0 items-center rounded-md px-1.5 text-sidebar-foreground outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring", collapsed && "justify-center px-0")}>
      <Wordmark ground="sidebar" markOnly={collapsed} />
    </Link>
  );
}

/** The Workspace's logo: always an image from the cacheable logo address, never markup; it is scaled down to fit and keeps
 * its proportions. An empty `name` is for where the Workspace's name stands next to it. */
function WorkspaceLogo({ src, name, className }: { src: string; name: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- a small picture at its own address, served with a year's cache
  return <img src={src} alt={name} data-workspace-logo="" className={cn("shrink-0 object-contain", className)} />;
}

/** The top bar on a phone, in place of the "?": a quiet button with the Workspace's name (cut with an ellipsis when long) and a chevron; its menu lists
 * the person's Workspaces (the same list and switching as the sidebar's switcher) and has New workspace. Help stays in More. Hidden from 768 px up. */
function PhoneWorkspaceMenu({ account }: { account: Account }) {
  const [pending, start] = useTransition();
  const [opening, setOpening] = useState("");
  const current = account.workspaces.find((w) => w.id === account.current);
  const name = current?.name ?? "Workspace";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger disabled={pending} aria-label={`Workspace: ${name}. Switch Workspace`} title={`Workspace: ${name}`} className="ml-auto inline-flex min-h-11 min-w-11 max-w-[8.5rem] items-center justify-end gap-1 rounded-md px-2 text-sm text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring max-[360px]:max-w-[6.5rem] md:hidden">
        {pending ? <Spinner className="size-4 shrink-0" /> : null}
        <span className="flex min-w-0 flex-col items-end"><span className="max-w-full truncate">{name}</span><StageMark stage={current?.stage} /></span>
        <ChevronsUpDown aria-hidden className="size-3.5 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60 max-w-[calc(100vw-1rem)]">
        <WorkspaceChoices account={account} start={start} onOpening={setOpening} />
        <DropdownMenuGroup>
          {!account.showcase && <DropdownMenuItem className="min-h-11" render={<a href="/first-steps?another=1" />}><Plus aria-hidden /> New workspace</DropdownMenuItem>}
          {!account.showcase && !account.guest && <DropdownMenuItem className="min-h-11" render={<Link href={KITS.href} />}>{ICONS[KITS.href]} Browse Starter Kits</DropdownMenuItem>}
        </DropdownMenuGroup>
        {pending && opening && <p role="status" className="px-2 py-1.5 text-xs text-muted-foreground">Opening {opening}…</p>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Under the wordmark: which Workspace this is, and the way to switch; in the demo only its name. */
function WorkspaceSwitcher({ account, logo }: { account: Account | null; logo: string | null }) {
  const { collapsed } = useSidebar();
  const [pending, start] = useTransition();
  const [opening, setOpening] = useState("");
  // A Practice Workspace still being made shows in the list: ask again until it is ready.
  useRefreshWhile(Boolean(account?.practiceMaking));
  const current = account?.workspaces.find((w) => w.id === account.current);
  const name = account ? (current?.name ?? "Workspace") : "Northwind Goods";
  // The Workspace's own logo, where its default Theme has one, in place of the initial (spec 0098 decision 18).
  const tile = logo ? <WorkspaceLogo src={logo} name="" className="size-7 rounded-md bg-card p-0.5" /> : <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-md bg-sidebar-primary text-xs font-semibold text-sidebar-primary-foreground">{account ? name[0]?.toUpperCase() : <FlaskConical className="size-3.5" />}</span>;
  const label = (
    <span className={cn("min-w-0 flex-1 text-left leading-tight", collapsed && "sr-only")}>
      <span className="flex items-center gap-1.5"><span className="truncate text-[13px] font-medium">{name}</span><StageMark stage={current?.stage} /></span>
      {pending && opening
        ? <span role="status" className="flex items-center gap-1 truncate text-xs text-muted-foreground"><Spinner className="size-3" />Opening {opening}…</span>
        : <span className="block truncate text-xs text-muted-foreground">{account ? "Ziffr" : "Shared demo"}</span>}
    </span>
  );
  const frame = "flex h-10 w-full items-center gap-2 rounded-md px-1.5 outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring";
  if (!account) return <Link href="/" className={frame} title={name}>{tile}{label}</Link>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger disabled={pending} title={`Workspace: ${name}`} className={cn(frame, collapsed && "justify-center px-0")}>
        {tile}{label}
        {!collapsed && <ChevronsUpDown aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side={collapsed ? "right" : "bottom"} className="w-60">
        <WorkspaceChoices account={account} start={start} onOpening={setOpening} />
        <DropdownMenuGroup>
          {!account.showcase && <DropdownMenuItem render={<a href="/first-steps?another=1" />}><Plus aria-hidden /> New workspace</DropdownMenuItem>}
          {!account.showcase && !account.guest && <DropdownMenuItem render={<Link href={KITS.href} />}>{ICONS[KITS.href]} Browse Starter Kits</DropdownMenuItem>}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The bottom of the sidebar: the signed-in person and their menu (Your settings, Plan and billing, Send feedback, Installation
 * settings, sign out). The Setup Guide is in Help. */
function UserMenu({ account }: { account: Account }) {
  if (account.showcase) return <ShowcaseMenu account={account} />;
  return <SignedInMenu account={account} />;
}

/** A Showcase visit's person menu: switch to another person of the same Showcase, or leave. No settings, no sign-out. */
function ShowcaseMenu({ account }: { account: Account }) {
  const { collapsed } = useSidebar();
  const [pending, start] = useTransition();
  const showcase = account.showcase!;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger disabled={pending} title={account.name} className={cn("flex h-10 w-full items-center gap-2 rounded-md px-1.5 text-[13px] outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring", collapsed && "justify-center px-0")}>
        <span aria-hidden className="stock flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold">{account.name[0]}</span>
        <span className={cn("min-w-0 flex-1 text-left leading-tight", collapsed && "sr-only")}>
          <span className="block truncate font-medium">{account.name}</span>
          <span className="block truncate text-xs text-muted-foreground">Showcase</span>
        </span>
        {!collapsed && <ChevronsUpDown aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side={collapsed ? "right" : "top"} className="w-72">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Sign in to {showcase.name} as</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={showcase.current} onValueChange={(id) => { if (id !== showcase.current) start(() => switchShowcaseViewer(String(id))); }}>
            {showcase.people.map((p) => <DropdownMenuRadioItem key={p.id} value={p.id}>{p.name}<span className="ml-auto text-xs text-muted-foreground">{p.role}, {p.workspace}</span></DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup><DropdownMenuItem render={<a href="/showcase/leave" />}><LogOut aria-hidden /> Leave the Showcase</DropdownMenuItem></DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SignedInMenu({ account }: { account: Account }) {
  const phone = usePhoneMenu();
  const { collapsed } = useSidebar();
  const [pending, start] = useTransition();
  const panel = useSlideOver();
  const path = usePathname();
  // The notice about an answer links to `?panel=feedback`: that opens My feedback, once, and leaves the address clean.
  const asked = useOpenPanel() === "feedback" && account.sendFeedback === true;
  const handled = useRef(false);
  useEffect(() => {
    if (!asked) { handled.current = false; return; }
    if (handled.current) return;
    handled.current = true;
    panel.open({ title: "Send feedback", description: "Tell the Ziffr team what is wrong or missing", content: <FeedbackPanel route={path} /> });
    writePanel(null);
  }, [asked, panel, path]);
  const yours = phone.list(yourPages(account))[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger disabled={pending} title={account.name} className={cn("flex h-9 w-full items-center gap-2 rounded-md px-1.5 text-[13px] outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring", collapsed && "justify-center px-0")}>
        <span aria-hidden className="stock flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold">{account.name[0]}</span>
        <span className={cn("min-w-0 flex-1 truncate text-left font-medium", collapsed && "sr-only")}>{account.name}</span>
        {!collapsed && <ChevronsUpDown aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side={collapsed ? "right" : "top"} className="w-56">
        <DropdownMenuGroup>
          {yours && <DropdownMenuItem render={<Link href={yours.href} />}>Your settings</DropdownMenuItem>}
          {account.plan && !phone.hides(PLAN.href) && <DropdownMenuItem render={<Link href={PLAN.href} />}>{PLAN.label}</DropdownMenuItem>}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <AppearanceMenuGroup />
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {/* Hosted Ziffr only (spec 0049): the layout sets the flag from the server's own test, never from the browser. */}
          {account.sendFeedback && <DropdownMenuItem onClick={() => panel.open({ title: "Send feedback", description: "Tell the Ziffr team what is wrong or missing", content: <FeedbackPanel route={path} /> })}>Send feedback</DropdownMenuItem>}
          {account.serverSection && !phone.hides(SERVER.href) && <DropdownMenuItem render={<Link href={SERVER.href} />}>{SERVER.label}</DropdownMenuItem>}
          {account.installationAdmin && !phone.hides(account.installationHref ?? INSTALLATION.href) && <DropdownMenuItem render={<Link href={account.installationHref ?? INSTALLATION.href} />}>{INSTALLATION.label}</DropdownMenuItem>}
          <DropdownMenuItem onClick={() => start(() => signOut())}>Sign out</DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The demo's "View as" person, where the signed-in app shows the user menu: their initial, name and role, opening the
 * picker of the demo's made-up people and "Leave the demo". Nothing is saved; the core checks the person again. */
function DemoMenu({ people }: { people: { profiles: Profile[]; current: string } }) {
  const phone = usePhoneMenu();
  const { collapsed } = useSidebar();
  const [pending, start] = useTransition();
  const me = people.profiles.find((p) => p.id === people.current);
  const yours = phone.list(yourPages(null))[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger disabled={pending} title={`Viewing as ${me?.name ?? ""}`} className={cn("flex h-10 w-full items-center gap-2 rounded-md px-1.5 text-[13px] outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring", collapsed && "justify-center px-0")}>
        <span aria-hidden className="stock flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold">{me?.name[0]}</span>
        <span className={cn("min-w-0 flex-1 text-left leading-tight", collapsed && "sr-only")}>
          <span className="block truncate font-medium">{me?.name}</span>
          <span className="block truncate text-xs text-muted-foreground">Viewing as {me?.role.toLowerCase()}</span>
        </span>
        {!collapsed && <ChevronsUpDown aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side={collapsed ? "right" : "top"} className="w-72">
        <DropdownMenuGroup>
          <DropdownMenuLabel>View the demo as</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={people.current} onValueChange={(id) => { if (id !== people.current) start(() => setViewer(String(id))); }}>
            {people.profiles.map((p) => <DropdownMenuRadioItem key={p.id} value={p.id}>{p.name}<span className="ml-auto text-xs text-muted-foreground">{p.role.toLowerCase()}</span></DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          {yours && <DropdownMenuItem render={<Link href={yours.href} />}>Your settings</DropdownMenuItem>}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <AppearanceMenuGroup />
        <DropdownMenuSeparator />
        {/* A full page load, not a client navigation (#14): the frame is drawn again without the demo. */}
        <DropdownMenuGroup><DropdownMenuItem render={<a href="/demo/leave" />}><LogOut aria-hidden /> Leave the demo</DropdownMenuItem></DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The phone's way around: four places and More, which opens everything else from the bottom. */
function PhoneTabs({ kits, due, dashboardsHref, pinned, workspace, account, guide, demoPages, upgrade, onUpdate }: { kits: boolean; onUpdate?: () => void; upgrade?: UpgradeOffer | null; due: number | Promise<number>; dashboardsHref: string; pinned: Pinned[]; workspace: TreeLink[]; account: Account | null; guide: string; demoPages: boolean }) {
  const path = usePathname();
  const home = useIsHome();
  const { on, go } = usePressed(path);
  const [more, setMore] = useState(false);
  // The bar lists only pages a phone reaches (spec 0055): each tab below is phone-first, and one that were not would be left out.
  const phone = usePhoneMenu();
  // A page change closes More.
  useEffect(() => setMore(false), [path]);
  return (
    <>
      <TabBar aria-label="Tabs">
        {!account?.guest && <TabBarItem render={<Link href="/" onClick={() => go("/")} />} icon={<House aria-hidden />} label="Home" active={on("/", home)} />}
        {!phone.hides(dashboardsHref) && <TabBarItem render={<Link href={dashboardsHref} onClick={() => go(dashboardsHref)} />} icon={<LayoutDashboard aria-hidden />} label="Dashboards" active={on(dashboardsHref, isOn(path, "/dashboards"))} />}
        {account?.guest && !phone.hides("/decks") && <TabBarItem render={<Link href="/decks" onClick={() => go("/decks")} />} icon={ICONS["/decks"]} label="Decks" active={on("/decks", isOn(path, "/decks"))} />}
        {!account?.guest && !phone.hides("/metrics") && <TabBarItem render={<Link href="/metrics" onClick={() => go("/metrics")} />} icon={<Hash aria-hidden />} label="Metrics" active={on("/metrics", isOn(path, "/metrics"))} />}
        {/* A Guest has Schedule only while something waits (#3086). */}
        {!phone.hides("/schedule") && <WaitingCount due={due}>{(n) => (account?.guest && n === 0 ? null : <TabBarItem render={<Link href="/schedule" onClick={() => go("/schedule")} />} icon={ICONS["/schedule"]} label="Schedule" active={on("/schedule", isOn(path, "/schedule") || path.startsWith("/actions"))} badge={n > 0 ? n : undefined} aria-label={n ? waitingWords(n) : undefined} />)}</WaitingCount>}
        <TabBarItem icon={<MoreHorizontal aria-hidden />} label="More" aria-haspopup="dialog" selected={more} onClick={() => setMore(true)} />
      </TabBar>
      <Sheet open={more} onOpenChange={setMore}>
        <SheetContent side="bottom" className="pb-[env(safe-area-inset-bottom)] md:hidden">
          <SheetHeader><SheetTitle>More</SheetTitle></SheetHeader>
          <div className="px-2 pb-3">{upgrade && <PhoneUpgrade offer={upgrade} className="mb-3" />}<MoreRows kits={kits} pinned={pinned} workspace={workspace} account={account} guide={guide} demoPages={demoPages} onHelp={() => setMore(false)} onUpdate={onUpdate && (() => { setMore(false); onUpdate(); })} /></div>
        </SheetContent>
      </Sheet>
    </>
  );
}

/** What More lists (#529): only what the tabs do not (no Home, Dashboards, Metrics or Schedule). Pinned dashboards (#509); "Work" (Decks,
 * Analyze); "This Workspace" (the current Workspace, which opens switching, its settings pages, Help, which holds the
 * Setup Guide); "You" (Your settings, Plan and billing, Installation settings for admins, Sign out last). Every row has an icon. */
function MoreRows({ kits, pinned, workspace, account, guide, demoPages, onHelp, onUpdate }: { kits: boolean; onUpdate?: () => void; pinned: Pinned[]; workspace: TreeLink[]; account: Account | null; guide: string; demoPages: boolean; onHelp: () => void }) {
  const path = usePathname();
  const openHelp = useOpenHelp(guide);
  const [pages, setPages] = useState(false);
  // Where the block is on and this is a phone: only phone pages, phone-first ahead of phone-ok, and no group without a row (spec 0055).
  const phone = usePhoneMenu();
  const link = (l: NavItem, icon?: React.ReactNode) => (
    <li key={l.href}><MenuRow render={<Link href={l.href} />} icon={icon} active={isOn(path, l.href)}>{l.label}</MenuRow></li>
  );
  const own = phone.list(account || demoPages ? yourPages(account) : []);
  const yours = own[0] && (
    <li><MenuRow render={<Link href={own[0].href} />} icon={<UserRound aria-hidden />} active={own.some((l) => isOn(path, l.href))}>Your settings</MenuRow></li>
  );
  const others = phone.list([...(account?.plan ? [PLAN] : []), ...(account?.serverSection ? [SERVER] : []), ...(account?.installationAdmin ? [{ ...INSTALLATION, href: account.installationHref ?? INSTALLATION.href }] : [])]);
  const shownWorkspace = phone.list(workspace);
  // A Guest has Decks in the bar.
  const shownPages = forGuest(phone.list([{ href: "/decks", label: "Decks" }, { href: "/analyze", label: "Analyze" }]), account?.guest, 0).filter((l) => !(account?.guest && l.href === "/decks"));
  return (
    <>
      {pinned.length > 0 && (
        <>
          <h2 className="px-2 pb-1 text-xs font-medium text-muted-foreground">Pinned dashboards</h2>
          <ul className="mb-2">{pinned.map((p) => link({ href: `/dashboards/${p.id}`, label: p.name }, ICONS["/dashboards"]))}</ul>
        </>
      )}
      {shownPages.length > 0 && (
        <>
          <h2 className="px-2 pb-1 text-xs font-medium text-muted-foreground">Work</h2>
          <ul className="mb-2">{shownPages.map((l) => link(l, ICONS[l.href]))}</ul>
        </>
      )}
      <h2 className="px-2 pb-1 text-xs font-medium text-muted-foreground">This Workspace</h2>
      <ul>
        {account && <PhoneWorkspaceSwitch account={account} />}
        {shownWorkspace.length > 0 && (
          <li>
            <MenuRow icon={<Settings2 aria-hidden />} aria-expanded={pages} aria-controls="more-workspace" onClick={() => setPages(!pages)}>
              Workspace settings<ChevronRight aria-hidden className={cn("ml-auto transition-transform motion-reduce:transition-none", pages && "rotate-90")} />
            </MenuRow>
            {pages && <ul id="more-workspace" className="ml-5 border-l border-border pl-2">{shownWorkspace.map((l) => link(l, ICONS[l.href] ?? <Blocks aria-hidden />))}</ul>}
          </li>
        )}
        {/* Starter Kits belong to no one Workspace: apart from the rows above (as at the foot of the sidebar). */}
        {kits && phone.list([KITS]).map((l) => <li key={l.href} className="my-1 border-y border-border py-1"><MenuRow render={<Link href={l.href} />} icon={ICONS[l.href]} active={isOn(path, l.href)}>{l.label}</MenuRow></li>)}
        {/* Help opens in the side panel; More closes first so the panel is the only sheet on screen. */}
        <li><MenuRow icon={<CircleHelp aria-hidden />} aria-haspopup="dialog" onClick={() => { onHelp(); openHelp("contents"); }}>Help</MenuRow></li>
        {onUpdate && <li><MenuRow icon={<CircleArrowUp aria-hidden />} aria-haspopup="dialog" onClick={onUpdate}>{UPDATE_LABEL}</MenuRow></li>}
        {account?.developer && <li><MenuRow render={<Link href="/developer-tools" />} icon={<Code2 aria-hidden />} active={isOn(path, "/developer-tools")}>Developer</MenuRow></li>}
      </ul>
      {demoPages && (
        <>
          <h2 className="mt-3 px-2 pb-1 text-xs font-medium text-muted-foreground">You</h2>
          <ul>
            {yours}
            <PhoneAppearance />
            {/* The guided tour is Home's card now; Leave the demo lives here so nothing floats over the page. */}
            {/* A full page load, not a client navigation (#14): the frame is drawn again without the demo. */}
            <li><MenuRow render={<a href="/demo/leave" />} icon={<LogOut aria-hidden />}>Leave the demo</MenuRow></li>
          </ul>
        </>
      )}
      {account && (
        <>
          <h2 className="mt-3 px-2 pb-1 text-xs font-medium text-muted-foreground">You</h2>
          <ul>
            {yours}
            {others.map((l) => link(l, ICONS[l.href]))}
            {/* A Showcase visit's person is made up: nothing of theirs is set. */}
            {!account.showcase && <PhoneAppearance />}
            <PhoneSignOut showcase={account.showcase} />
          </ul>
        </>
      )}
    </>
  );
}
