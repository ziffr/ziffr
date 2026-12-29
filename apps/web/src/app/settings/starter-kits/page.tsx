// The Packs page (specs 0030 and 0072, GLOSSARY: Pack): the Packs installed in the Workspace and what each added, for
// everyone in it but Guests; Owners and Admins find and install one, after seeing every item drawn with Sample Data;
// whoever has Pack Drafts has theirs beside them. Which view opens may be named in the address (?view=).
import { redirect } from "next/navigation";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { listInstalledPacks } from "@ziffr/core/packs";
import { listSolutions } from "@ziffr/core/solutions";
import { findPacks, marketplaceOn, marketplaceReportLinks, marketplaceUpdates, marketplaceWithdrawals } from "@ziffr/core/marketplace";
import { exportOptions } from "@ziffr/core/pack-export";
import { listPackDrafts, mayHavePackDrafts } from "@ziffr/core/pack-drafts";
import { can } from "@ziffr/core/actor";
import { offeredItems } from "@ziffr/core/pack-updates";
import { numberStyleOf } from "@ziffr/core/workspace-settings";
import { getProfileMap } from "@/lib/data";
import { ListPage } from "@/components/page-templates";
import { listIncludedPackCards } from "@ziffr/core/included-pack-cards";
import { PacksScreen } from "./screen";
import { installationActor } from "@/lib/installation";
import { isInstallationAdmin } from "@ziffr/core/installation-admins";
import { KitTerms } from "./kit-terms";
import { ImportFromFile } from "./import-file";
import { offersMadeUpNumbers } from "@ziffr/core/practice-fill";
import { packCards } from "@ziffr/core/pack-after-card";
import { listKitFavourites } from "@ziffr/core/kit-favourites";

export default async function PacksPage({ searchParams }: { searchParams?: Promise<{ view?: string | string[] }> }) {
  // Which view to open: only a word the screen knows opens anything but the first, and it shows nothing more.
  const view = (await searchParams)?.view;
  const actor = await currentActor();
  // "My Starter Kits" is under Developer now; the old address of the view leads there, where there are drafts to show.
  if (view === "mine" && mayHavePackDrafts(actor) && !(await isDemo())) redirect("/developer-tools/packs");
  // A Guest sees only what is shared with them: the menus offer them no Workspace pages, so the page refuses them too.
  if (actor.role === "guest") redirect("/metrics");
  const [installed, demo, numberStyle, people, offers] = await Promise.all([listInstalledPacks(actor), isDemo(), numberStyleOf(actor.workspaceId), getProfileMap(), offeredItems(actor)]);
  const manages = !demo && (actor.role === "owner" || actor.role === "admin");
  // Kit Solutions are managed by Owners and Admins only; the core checks that again.
  const solutions = manages ? await listSolutions(actor) : [];
  // What this person may put into a Pack: names only, of what they see. Nothing for a Guest.
  const options = can(actor, "create") ? await exportOptions(actor) : null;
  // The Marketplace only for those who install, and only when the Installation turned the connection on.
  const market = manages && (await marketplaceOn());
  // Where the connection is off, whether to offer the viewer the way to its setting.
  const admin = manages && !market ? await installationActor().then((a) => (a ? isInstallationAdmin(a) : false)) : false;
  // Where Packs come from (spec 0072): the Marketplace's newest list, asked here with a short time limit so that the page
  // is never held for long; or, while the connection is off, Ziffr's own Packs, from the bundled files only.
  const [found, included, updates] = await Promise.all([
    market ? findPacks(actor, "") : null,
    manages && !market ? listIncludedPackCards(actor) : [],
    market ? marketplaceUpdates(actor) : [],
  ]);
  // "Report this Pack" on installed Marketplace Packs, for everyone who sees them, while the connection is on.
  const reports = await marketplaceReportLinks(actor);
  // Packs the Marketplace withdrew, as its last answer said: one line for everyone who sees the installed Packs.
  const withdrawn = await marketplaceWithdrawals(actor);
  // In their own Practice Workspace a Set up's Metrics can be filled with made-up numbers (spec 0063).
  const practice = manages && (await offersMadeUpNumbers(actor));
  // What is left to do after a Pack's set-up, while "Use this pack" is switched on (spec 0068).
  const after = manages ? await packCards(actor) : [];
  // The viewer's own Pack Drafts (spec 0073), while the Installation has them switched on; never in the demo.
  const drafts = !demo && mayHavePackDrafts(actor) ? await listPackDrafts(actor) : null;
  // The viewer's own Favourites, pack ids only; the demo, shared by everyone looking, has none.
  const favourites = demo ? null : await listKitFavourites(actor);
  return (
    <ListPage wide title="Starter Kits" sub="Ready-made for your kind of work."
      actions={manages ? <ImportFromFile viewer={actor.personId} numberStyle={numberStyle} /> : undefined}>
      {!demo && <KitTerms actor={actor} manages={manages} />}
      <PacksScreen
        // Only the installer's name goes to the browser, never the rest of a profile.
        installed={installed.map((p) => ({ ...p, installedBy: p.installedBy ? people[p.installedBy]?.name ?? null : null }))}
        manages={manages}
        // "Export as Pack" gives way to Pack Drafts where those are switched on (spec 0073).
        exportable={drafts === null ? options : null}
        // Ids, names and versions of the viewer's own drafts, no document.
        drafts={drafts}
        // The exporter's own name, as the editable Author of the Pack they export.
        authorName={people[actor.personId]?.name ?? ""}
        offers={offers}
        included={included}
        off={manages && !market ? { admin } : null}
        // The newest list, of the Marketplace's public fields, and which of it is suggested and why; null while off.
        marketplace={found}
        updates={updates}
        reports={reports}
        withdrawn={withdrawn}
        demo={demo}
        guest={false} // a Guest was sent away above
        viewer={actor.personId}
        numberStyle={numberStyle}
        practice={practice}
        solutions={solutions}
        favourites={favourites}
        after={after}
        view={typeof view === "string" ? view : undefined}
      />
    </ListPage>
  );
}
