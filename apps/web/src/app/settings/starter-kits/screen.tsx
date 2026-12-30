"use client";
// The Starter Kits page (specs 0030, 0072 and 0140, GLOSSARY: Starter Kit, Favourite Starter Kit, Preview, Sample
// Data): its tabs All, Favourites, Installed and Made by us. Owners and Admins find kits under All (the Marketplace, or
// Ziffr's own while the connection is off; adding one from a file is the page header's button, import-file.tsx);
// whoever has Starter Kit Drafts sees under Made by us the installed kits they published and the way to their drafts
// (Developer, Starter Kits); everyone else sees the installed ones. What a tab holds is decided by what the page was
// given: nothing here decides who may see or do something.
import { MarketplaceOff } from "./off";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { Heart, Inbox, LayoutGrid, Users } from "lucide-react";
import { InSidebar, KitPane, useKitPlace } from "@/components/kit-sidebar";
import { SidebarItem } from "@/components/ui/sidebar";
import { toast } from "sonner";
import { filterKits, inTab, sortKits, withOfferedSystems, type KitFilter, type KitSort } from "@ziffr/core/kit-browse";
import { favouriteStarterKit } from "@/app/pack-actions";
import { shown, unwrap } from "@/lib/action-error";
import { FavouriteHeart, KitHead, KitLayout, KitSearch, matchesWords } from "./browse";
import type { OfferedItem } from "@ziffr/core/pack-updates";
import { Offers } from "./manage";
import { FindPacks } from "./find";
import type { FoundPacks } from "@ziffr/core/marketplace";
import { IncludedPacks, place } from "./included";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { ExportOptions } from "@ziffr/core/pack-export";
import { ExportPack } from "./export";
import type { PackDraftSummary } from "@ziffr/core/pack-drafts";
import type { PackCard } from "@ziffr/core/pack-after-card";
import type { ShownPack } from "./installed";
import { InstalledCard, SolutionCard } from "./installed-card";
import { KIT_GRID } from "./card-shape";
import type { InstalledSolution } from "@ziffr/core/solutions";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { IncludedPackCard } from "@ziffr/core/included-pack-cards";

/** The views of the page, by the word the address names them with. */
export type PacksView = "find" | "favourites" | "installed" | "made";

const TAB = "h-11 flex-none px-3 text-base data-active:font-semibold";

type Props = {
  /** The Pack Tag a kit's page led here with. */ tag?: string;
  /** Set while the connection is off, for those who install; `admin`: the viewer runs the Installation. */
  off?: { admin: boolean } | null;
  /** Kit Solutions installed from or into this Workspace, for Owners and Admins. */ solutions?: InstalledSolution[];
  installed: ShownPack[]; manages: boolean; exportable?: ExportOptions | null;
  /** The viewer's Starter Kit Drafts (spec 0073); null while they have none to have. */ drafts?: PackDraftSummary[] | null;
  authorName?: string; offers?: OfferedItem[]; included?: IncludedPackCard[];
  /** The Marketplace's newest list; null while the connection is off. */ marketplace?: FoundPacks | null;
  updates?: { installId: number; version: string }[]; withdrawn?: { installId: number; reason: string }[];
  demo: boolean; guest: boolean; viewer: string; numberStyle: NumberStyle;
  /** The ways after a Starter Kit's set-up (spec 0068), for Owners and Admins. */ after?: PackCard[];
  /** The view the address asks for; one the viewer does not have opens the first. */ view?: string;
  /** The viewer's own Favourite Starter Kits (pack ids); null where they may have none. */ favourites?: string[] | null;
  /** The way to add a kit from a file, beside the sort. */ actions?: React.ReactNode;
  /** What stands between the header and the views, such as the terms of bought kits. */ terms?: React.ReactNode;
};

/** The Starter Kits page's views, with what the page found the viewer may see. */
export function PacksScreen({ off = null, installed, manages, exportable = null, drafts = null, authorName = "", offers = [], included = [], marketplace = null, updates = [], withdrawn = [], demo, guest, viewer, numberStyle, after = [], view, solutions = [], favourites = null, tag, actions, terms }: Props) {
  const [q, setQ] = useState("");
  const [countAt, setCountAt] = useState<HTMLElement | null>(null);
  const [sortAt, setSortAt] = useState<HTMLElement | null>(null);
  const inSidebar = useKitPlace("views") !== null;
  const views: PacksView[] = [...(manages ? ["find" as const] : []), ...(favourites ? ["favourites" as const] : []), "installed", ...(drafts ? ["made" as const] : [])];
  // Owners and Admins start at All; everyone else at what is installed.
  const firstView: PacksView = manages ? "find" : "installed";
  const [asked, setAsked] = useState(view);
  const open = views.find((v) => v === asked) ?? firstView;
  // Kept in the address, so that coming back to the page opens the same view.
  const show = (next: PacksView) => {
    setAsked(next);
    window.history.replaceState(null, "", next === firstView ? "/settings/starter-kits" : `/settings/starter-kits?view=${next}`);
  };
  const [filter, setFilter] = useState<KitFilter>({});
  const [sort, setSort] = useState<KitSort>("suggested");
  const browsing = { filter, setFilter, sort, setSort, q, setQ };
  const [hearts, setHearts] = useState<ReadonlySet<string>>(() => new Set(favourites ?? []));
  // Shown at once, and taken back when the server refuses.
  const flip = (id: string, on: boolean) => setHearts((was) => { const next = new Set(was); if (on) next.add(id); else next.delete(id); return next; });
  const toggle = favourites ? async (id: string) => {
    const on = !hearts.has(id);
    flip(id, on);
    try {
      unwrap(await favouriteStarterKit(id, on));
    } catch (e) {
      flip(id, !on);
      toast.error("Favourite not saved", { description: shown(e) });
    }
  } : null;
  const heart = (id: string, name: string) => toggle && <FavouriteHeart name={name} on={hearts.has(id)} onToggle={() => void toggle(id)} />;
  const newer = (p: ShownPack) => (manages && included.find((i) => i.installed?.installId === p.id && i.update)?.update) || null;
  const offered = (p: ShownPack) => updates.filter((u) => u.installId === p.id).map((u) => u.version);
  const gone = (p: ShownPack) => withdrawn.find((w) => w.installId === p.id)?.reason ?? null;
  // Kits this Workspace's viewer made: what one of their drafts was published as.
  const ours = new Set((drafts ?? []).flatMap((d) => (d.publish ? [d.publish.id] : [])));
  const installedKits = withOfferedSystems(installed.map((p) => ({ ...p.about, id: p.packId, name: p.name, installed: true, ours: ours.has(p.packId), pack: p })));
  // A card takes a listing's picture only for a kit Ziffr itself got from the Marketplace, never for a file that names
  // a listed kit's id.
  const listingOf = (p: ShownPack) => (p.source === "marketplace" && marketplace?.reachable ? marketplace.packs.find((l) => l.id === p.packId) : undefined);
  const rows = (kits: typeof installedKits, label: string) => kits.length > 0 && (
    <ul aria-label={label} className={KIT_GRID}>
      {kits.map(({ pack: p }) => (
        <InstalledCard key={p.id} pack={p} manages={manages} card={after.find((c) => c.installId === p.id) ?? null} update={Boolean(newer(p) || offered(p).length)}
          withdrawn={gone(p) !== null} listing={listingOf(p)} heart={heart(p.packId, p.name)} />
      ))}
    </ul>
  );
  const worded = <K extends { name: string; worksWith: string[] }>(kits: K[]) => kits.filter((k) => matchesWords(k, q));
  const search = <KitSearch value={q} onChange={setQ} />;
  const listedRows = sortKits(filterKits(worded(installedKits), filter), sort);
  const installedView = (
    <div className="space-y-8">
      {manages && <Offers offers={offers} />}
      {solutions.length > 0 && <ul aria-label="Starter Kits of several Workspaces" className={KIT_GRID}>{solutions.map((s) => <SolutionCard key={s.id} solution={s} />)}</ul>}
      {guest ? <p className="text-sm text-muted-foreground">Guests do not see the Workspace&rsquo;s Starter Kits.</p>
        : !installed.length ? !solutions.length && <p className="text-sm text-muted-foreground">No Starter Kit yet.{manages ? " Pick one under All, or use Import from file." : ""}</p>
          : (
            <KitLayout kits={worded(installedKits)} browsing={browsing} above={search}>
              {rows(listedRows, "Installed in this Workspace") || <p className="text-sm text-muted-foreground">No Starter Kit matches. Take a filter away.</p>}
            </KitLayout>
          )}
      {exportable && <ExportPack options={exportable} defaultAuthor={authorName} viewer={viewer} numberStyle={numberStyle} />}
      {demo && <p className="text-sm text-muted-foreground">The demo installs no Starter Kits: the Workspace is shared by everyone looking at it.</p>}
    </div>
  );
  // Ziffr's own kits, while the connection is off.
  const ownKits = (tab: "all" | "favourites") => {
    const kits = withOfferedSystems([...included].sort((a, b) => place(a.id) - place(b.id)).map((c) => ({ ...c.about, id: c.id, name: c.name, installed: !!c.installed, card: c })));
    const tabbed = worded(inTab(kits, tab, hearts));
    const listed = sortKits(filterKits(tabbed, filter), sort);
    const others = tab === "favourites" ? sortKits(filterKits(worded(inTab(installedKits, tab, hearts)).filter((k) => !kits.some((c) => c.id === k.id)), filter), sort) : [];
    return (
      <KitLayout kits={tabbed} browsing={browsing} above={search} shown={listed.length + others.length}>
        {listed.length > 0 && <IncludedPacks packs={listed.map((k) => k.card)} viewer={viewer} numberStyle={numberStyle} heart={heart} />}
        {rows(others, "Installed Favourites")}
        {!listed.length && !others.length && <p className="text-sm text-muted-foreground">{tab === "favourites" && !tabbed.length ? "No Favourite here yet. Press the heart on a Starter Kit to keep it." : "No Starter Kit matches. Take a filter away."}</p>}
      </KitLayout>
    );
  };
  const listing = (tab: "all" | "favourites") => marketplace && (
    <FindPacks first={marketplace} installed={installed.map((p) => p.packId)} updatable={installed.filter((p) => offered(p).length).map((p) => p.packId)} initialTag={tag} tab={tab} favourites={hearts} onFavourite={toggle && ((id) => void toggle(id))} browsing={browsing}
      unlisted={tab === "favourites" ? (listed) => rows(sortKits(filterKits(worded(inTab(installedKits, tab, hearts)).filter((k) => !listed.has(k.id)), filter), sort), "Installed Favourites") : undefined} />
  );
  // A Member has Favourites of what is installed only: they find no kits.
  const favouriteRows = sortKits(filterKits(worded(inTab(installedKits, "favourites", hearts)), filter), sort);
  const favouritesView = manages ? (marketplace ? listing("favourites") : ownKits("favourites")) : (
    <KitLayout kits={worded(inTab(installedKits, "favourites", hearts))} browsing={browsing} above={search}>
      {rows(favouriteRows, "Favourites") || <p className="text-sm text-muted-foreground">No Favourite here yet. Press the heart on a Starter Kit to keep it.</p>}
    </KitLayout>
  );
  const head = (body: React.ReactNode) => (
    <KitHead.Provider value={{ count: countAt, sort: sortAt }}>
      <div className="space-y-5">
        <div className="border-b border-[var(--border)] pb-3">
          <p role="status" className="text-sm text-muted-foreground"><span className="max-sm:hidden">Ready-made setups for your kind of work.</span><span ref={setCountAt} /></p>
          <div className="mt-2 flex flex-wrap items-start gap-x-3 gap-y-1">
            <div ref={setSortAt} className="flex min-h-11 items-center empty:hidden sm:min-h-9" />
            {actions}
          </div>
        </div>
        {terms}
        {body}
      </div>
    </KitHead.Provider>
  );
  if (views.length === 1) return head(installedView);
  // What All says of the installed kits that need a look: their rows, with what can be done, are under Installed.
  const notes = !manages ? [] : [
    ...installed.flatMap((p) => {
      const reason = gone(p);
      const own = newer(p);
      return [
        ...(reason === null ? [] : [`${p.name} was withdrawn from the Marketplace: ${reason}`]),
        ...(own ? [`${p.name}: version ${own} comes with this Ziffr.`] : []),
        ...offered(p).map((v) => `${p.name}: version ${v} is on the Marketplace.`),
      ];
    }),
    ...(offers.length ? ["New versions are offered for things from your Starter Kits."] : []),
  ];
  const made = installedKits.filter((k) => k.ours);
  const entries: { view: PacksView; label: string; icon: React.ReactNode }[] = [
    { view: "find", label: "All", icon: <LayoutGrid aria-hidden /> },
    { view: "favourites", label: "Favourites", icon: <Heart aria-hidden /> },
    { view: "installed", label: `Installed (${installed.length + solutions.length})`, icon: <Inbox aria-hidden /> },
    { view: "made", label: "Made by us", icon: <Users aria-hidden /> },
  ];
  return head(
    <Tabs value={open} onValueChange={(v) => show(v as PacksView)} className="gap-6">
      <InSidebar place="views">
        <nav aria-label="Starter Kit views" className="flex flex-col gap-0.5">
          {entries.filter((e) => views.includes(e.view)).map((e) => (
            <SidebarItem key={e.view} icon={e.icon} label={e.label} active={open === e.view} onClick={() => show(e.view)} className="pointer-coarse:h-11" />
          ))}
        </nav>
      </InSidebar>
      <TabsList variant="line" className={cn("w-full flex-wrap justify-start border-b border-[var(--border)] group-data-horizontal/tabs:h-auto", inSidebar && "md:hidden")}>
        {manages && <TabsTrigger value="find" className={TAB}>All</TabsTrigger>}
        {favourites && <TabsTrigger value="favourites" className={TAB}>Favourites</TabsTrigger>}
        <TabsTrigger value="installed" className={TAB}>Installed ({installed.length + solutions.length})</TabsTrigger>
        {drafts && <TabsTrigger value="made" className={TAB}>Made by us</TabsTrigger>}
      </TabsList>
      {manages && (
        // Kept while another view is open, so that a search is still there on the way back.
        <TabsContent value="find" keepMounted className="space-y-8">
          <KitPane.Provider value={open === "find"}>
          {notes.length > 0 && (
            <ul aria-label="Installed Starter Kits to look at" className="space-y-2">
              {notes.map((note, i) => (
                <li key={i} className="flex flex-wrap items-center justify-between gap-x-3 rounded-[var(--radius-control)] border border-input px-3 text-sm">
                  <span className="min-w-0 py-2 [overflow-wrap:anywhere]">{note}</span>
                  <Button variant="link" className="h-11 px-0" onClick={() => show("installed")}>See Installed</Button>
                </li>
              ))}
            </ul>
          )}
          {off && <MarketplaceOff admin={off.admin} />}
          {marketplace ? listing("all") : included.length > 0 && ownKits("all")}
          </KitPane.Provider>
        </TabsContent>
      )}
      {favourites && <TabsContent value="favourites">{favouritesView}</TabsContent>}
      <TabsContent value="installed">{installedView}</TabsContent>
      {drafts && (
        <TabsContent value="made" className="space-y-8">
          {/* Drafts are made and published under Developer; here are the ones that became installed kits. */}
          <Link href="/developer-tools/packs" className={cn(buttonVariants({ variant: "outline" }), "h-11")}>My Starter Kits ({drafts.length})</Link>
          {made.length > 0 ? <KitLayout kits={worded(made)} browsing={browsing} above={search}>{rows(sortKits(filterKits(worded(made), filter), sort), "Made by us and installed")}</KitLayout>
            : <p className="text-sm text-muted-foreground">No Starter Kit you published is installed here yet.</p>}
        </TabsContent>
      )}
    </Tabs>
  );
}
