// One installed Starter Kit's own page (spec 0143; GLOSSARY: Starter Kit): everything about it and every action the
// person may take, for everyone in the Workspace but Guests. An id is a number (an install) or "s" and a number (a kit
// of several Workspaces, Owners and Admins only). Owners and Admins of a kit the Marketplace lists are led to that
// kit's page, which holds the same. The core scopes every list to the Workspace; an id outside it leads to the list.
import { redirect } from "next/navigation";
import { listInstalledPacks } from "@ziffr/core/packs";
import { listSolutions } from "@ziffr/core/solutions";
import { marketplaceOn, marketplaceReportLinks, marketplaceUpdates, marketplaceWithdrawals } from "@ziffr/core/marketplace";
import { listIncludedPackCards } from "@ziffr/core/included-pack-cards";
import { offersMadeUpNumbers } from "@ziffr/core/practice-fill";
import { packCards } from "@ziffr/core/pack-after-card";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { getProfileMap } from "@/lib/data";
import { TrailName } from "@/components/page-trail";
import { InstalledPanel } from "../../installed";
import { InstalledNoShot } from "../../installed-card";
import { Solutions } from "../../solutions";
import { findListing } from "../../listing";

const ID = /^s?[1-9][0-9]{0,14}$/;
const LIST = "/settings/starter-kits?view=installed";

export default async function InstalledKitPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await currentActor();
  if (actor.role === "guest") redirect("/metrics");
  if (!ID.test(id)) redirect(LIST);
  const demo = await isDemo();
  const manages = !demo && (actor.role === "owner" || actor.role === "admin");
  if (id.startsWith("s")) {
    const solution = manages ? (await listSolutions(actor)).find((s) => s.id === Number(id.slice(1))) : undefined;
    if (!solution) redirect(LIST);
    return <div className="layout-wide space-y-4"><TrailName name={solution.name} /><h1 className="text-2xl font-[650] tracking-tight">{solution.name}</h1><Solutions solutions={[solution]} /></div>;
  }
  const installed = await listInstalledPacks(actor);
  const pack = installed.find((p) => p.id === Number(id));
  // Also where it has just been uninstalled.
  if (!pack) redirect(LIST);
  const market = manages && (await marketplaceOn());
  // Only a kit that came from the Marketplace: a file naming a listed id stays here.
  if (market && pack.source === "marketplace" && (await findListing(actor, pack.packId, pack.name))) redirect(`/settings/starter-kits/kit/${pack.packId}?q=${encodeURIComponent(pack.name)}`);
  const [people, included, updates, reports, withdrawn, practice, after] = await Promise.all([
    getProfileMap(), manages && !market ? listIncludedPackCards(actor) : [], market ? marketplaceUpdates(actor) : [],
    marketplaceReportLinks(actor), marketplaceWithdrawals(actor), manages ? offersMadeUpNumbers(actor) : false, manages ? packCards(actor) : [],
  ]);
  return (
    <div className="layout-wide space-y-4">
      <TrailName name={pack.name} />
      <h1 className="text-2xl font-[650] tracking-tight">{pack.name}</h1>
      <InstalledNoShot pack={pack} />
      <ul aria-label="In this Workspace" className="space-y-3">
        <InstalledPanel
          // Only the installer's name goes to the browser, never the rest of a profile.
          pack={{ ...pack, installedBy: pack.installedBy ? people[pack.installedBy]?.name ?? null : null }}
          manages={manages} card={after.find((c) => c.installId === pack.id) ?? null}
          includedUpdate={included.find((i) => i.installed?.installId === pack.id)?.update ?? null}
          marketplaceUpdates={updates.filter((u) => u.installId === pack.id).map((u) => u.version)}
          withdrawn={withdrawn.find((w) => w.installId === pack.id)?.reason ?? null}
          report={reports.find((r) => r.installId === pack.id)?.address ?? null}
          viewer={actor.personId} practice={practice} />
      </ul>
    </div>
  );
}
