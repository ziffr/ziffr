"use client";
// The Packs page (specs 0030 and 0072, GLOSSARY: Pack, Preview, Sample Data): its views. Owners and Admins have Find a
// Pack (the Marketplace, or Ziffr's own Packs while the connection is off; adding one from a file is the page header's
// button, import-file.tsx) and Installed; whoever has Pack Drafts has My Packs beside them; everyone else sees the installed Packs only. What a view holds is decided by
// what the page was given: nothing here decides who may see or do something.
import { Button } from "@/components/ui/button";
import { useState } from "react";
import type { OfferedItem } from "@ziffr/core/pack-updates";
import { Offers } from "./manage";
import { FindPacks } from "./find";
import type { FoundPacks } from "@ziffr/core/marketplace";
import { IncludedPacks } from "./included";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { ExportOptions } from "@ziffr/core/pack-export";
import { ExportPack } from "./export";
import { MyPacks } from "./my-packs";
import type { PackDraftSummary } from "@ziffr/core/pack-drafts";
import type { PackCard } from "@ziffr/core/pack-after-card";
import { InstalledRow, type ShownPack } from "./installed";
import { Solutions } from "./solutions";
import type { InstalledSolution } from "@ziffr/core/solutions";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { IncludedPackCard } from "@ziffr/core/included-pack-cards";

/** The views of the page, by the word the address names them with. */
export type PacksView = "find" | "installed" | "mine";

const TAB = "h-11 flex-none px-3 text-base data-active:font-semibold";

/** The Packs page's views, with what the page found the viewer may see. */
export function PacksScreen({ installed, manages, exportable = null, drafts = null, publishing = false, authorName = "", offers = [], included = [], marketplace = null, updates = [], reports = [], withdrawn = [], demo, guest, viewer, numberStyle, practice = false, after = [], view, solutions = [] }: { /** Kit Solutions installed from or into this Workspace, for Owners and Admins. */ solutions?: InstalledSolution[]; installed: ShownPack[]; manages: boolean; exportable?: ExportOptions | null; /** The viewer's Starter Kit Drafts (spec 0073); null while they have none to have. */ drafts?: PackDraftSummary[] | null; /** Whether the Marketplace may be asked about those drafts. */ publishing?: boolean; authorName?: string; offers?: OfferedItem[]; included?: IncludedPackCard[]; /** The Marketplace's newest list; null while the connection is off. */ marketplace?: FoundPacks | null; updates?: { installId: number; version: string }[]; reports?: { installId: number; address: string }[]; withdrawn?: { installId: number; reason: string }[]; demo: boolean; guest: boolean; viewer: string; numberStyle: NumberStyle; /** The viewer's own Practice Workspace (spec 0063). */ practice?: boolean; /** The ways after a Starter Kit's set-up (spec 0068), for Owners and Admins. */ after?: PackCard[]; /** The view the address asks for; one the viewer does not have opens the first. */ view?: string }) {
  const views: PacksView[] = [...(manages ? ["find" as const] : []), "installed", ...(drafts ? ["mine" as const] : [])];
  const [asked, setAsked] = useState(view);
  const open = views.find((v) => v === asked) ?? views[0]!;
  // Kept in the address, so that coming back to the page opens the same view.
  const show = (next: PacksView) => {
    setAsked(next);
    window.history.replaceState(null, "", next === views[0] ? "/settings/starter-kits" : `/settings/starter-kits?view=${next}`);
  };
  const newer = (p: ShownPack) => (manages && included.find((i) => i.installed?.installId === p.id && i.update)?.update) || null;
  const offered = (p: ShownPack) => updates.filter((u) => u.installId === p.id).map((u) => u.version);
  const gone = (p: ShownPack) => withdrawn.find((w) => w.installId === p.id)?.reason ?? null;
  const installedView = (
    <div className="space-y-8">
      {manages && <Offers offers={offers} />}
      <Solutions solutions={solutions} />
      {guest ? <p className="text-sm text-muted-foreground">Guests do not see the Workspace&rsquo;s Starter Kits.</p>
        : !installed.length ? !solutions.length && <p className="text-sm text-muted-foreground">No Starter Kit yet.{manages ? " Pick one under Find a Starter Kit, or use Import from file." : ""}</p>
          : (
            <ul aria-label="Installed in this Workspace" className="stock divide-y divide-[var(--border)] rounded-[var(--radius-card)]">
              {installed.map((p) => (
                <InstalledRow key={p.id} pack={p} manages={manages} card={after.find((c) => c.installId === p.id) ?? null} includedUpdate={newer(p)} marketplaceUpdates={offered(p)}
                  withdrawn={gone(p)} report={reports.find((r) => r.installId === p.id)?.address ?? null} viewer={viewer} practice={practice} />
              ))}
            </ul>
          )}
      {exportable && <ExportPack options={exportable} defaultAuthor={authorName} viewer={viewer} numberStyle={numberStyle} />}
      {demo && <p className="text-sm text-muted-foreground">The demo installs no Starter Kits: the Workspace is shared by everyone looking at it.</p>}
    </div>
  );
  if (views.length === 1) return installedView;
  // What Find a Pack says of the installed Packs that need a look: their rows, with what can be done, are under Installed.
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
  return (
    <Tabs value={open} onValueChange={(v) => show(v as PacksView)} className="gap-6">
      <TabsList variant="line" className="w-full flex-wrap justify-start border-b border-[var(--border)] group-data-horizontal/tabs:h-auto">
        {manages && <TabsTrigger value="find" className={TAB}>Find a Starter Kit</TabsTrigger>}
        <TabsTrigger value="installed" className={TAB}>Installed ({installed.length + solutions.length})</TabsTrigger>
        {drafts && <TabsTrigger value="mine" className={TAB}>My Starter Kits ({drafts.length})</TabsTrigger>}
      </TabsList>
      {manages && (
        // Kept while another view is open, so that a search is still there on the way back.
        <TabsContent value="find" keepMounted className="space-y-8">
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
          {included.length > 0 && <IncludedPacks packs={included} viewer={viewer} numberStyle={numberStyle} />}
          {marketplace && <FindPacks first={marketplace} installed={installed.map((p) => p.packId)} viewer={viewer} numberStyle={numberStyle} />}
        </TabsContent>
      )}
      <TabsContent value="installed">{installedView}</TabsContent>
      {drafts && <TabsContent value="mine"><MyPacks drafts={drafts} publishing={publishing} /></TabsContent>}
    </Tabs>
  );
}
