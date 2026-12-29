// A Marketplace Starter Kit's own page (specs 0072 and 0143; GLOSSARY: Starter Kit, Marketplace). Only Owners and
// Admins find Starter Kits, never in the demo, and only while the connection is on: everyone else is sent to the list,
// which shows them what they may see. The address is untrusted: the id and words go to the core, which checks them.
// Where the Marketplace's file is refused (withdrawn, bad signature, unreachable) an installed kit keeps its actions
// here, with a fixed note and nothing of that file.
import { notFound, redirect } from "next/navigation";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { getProfileMap } from "@/lib/data";
import { listInstalledPacks } from "@ziffr/core/packs";
import { marketplaceConfig, marketplaceOn, marketplaceReportLinks, marketplaceUpdates, marketplaceWithdrawals, readMarketplacePack } from "@ziffr/core/marketplace";
import { settingsInEffect } from "@ziffr/core/settings-in-effect";
import { numberStyleOf } from "@ziffr/core/workspace-settings";
import { offersMadeUpNumbers } from "@ziffr/core/practice-fill";
import { packCards } from "@ziffr/core/pack-after-card";
import { listKitFavourites } from "@ziffr/core/kit-favourites";
import { findListing } from "../../../listing";
import { KitPage } from "../../../kit-page";
import { InstalledPanel } from "../../../installed";
import { TrailName } from "@/components/page-trail";

const PART = /^[a-z0-9][a-z0-9-]{0,59}$/;

export default async function StarterKitPage({ params, searchParams }: { params: Promise<{ publisher: string; slug: string }>; searchParams?: Promise<{ q?: string | string[] }> }) {
  const [{ publisher, slug }, query] = await Promise.all([params, searchParams]);
  const actor = await currentActor();
  if (actor.role === "guest") redirect("/metrics");
  const demo = await isDemo();
  if (demo || (actor.role !== "owner" && actor.role !== "admin") || !(await marketplaceOn())) redirect("/settings/starter-kits");
  if (!PART.test(publisher) || !PART.test(slug)) notFound();
  const id = `${publisher}/${slug}`;
  const q = typeof query?.q === "string" ? query.q.slice(0, 100) : "";
  const listing = await findListing(actor, id, q || slug.replaceAll("-", " "));
  if (!listing) notFound();
  // A refusal is kept, not thrown, until it is known whether the kit is installed here.
  let refusal: unknown;
  const [read, installed, numberStyle, people, updates, reports, withdrawn, practice, after, favourites, settings] = await Promise.all([
    readMarketplacePack(actor, id, listing.version).catch((e: unknown) => { refusal = e; return undefined; }), listInstalledPacks(actor), numberStyleOf(actor.workspaceId), getProfileMap(),
    marketplaceUpdates(actor), marketplaceReportLinks(actor), marketplaceWithdrawals(actor), offersMadeUpNumbers(actor), packCards(actor), listKitFavourites(actor), settingsInEffect(),
  ]);
  const mine = installed.filter((p) => p.packId === id);
  if (!read?.ok && !mine.length) {
    if (!read) throw refusal;
    return <p className="p-4 text-sm">The Marketplace&rsquo;s file is not a Starter Kit Ziffr can install: {read.problems[0]?.message}</p>;
  }
  const installs = mine.map((p) => ({
    // Only the installer's name goes to the browser, never the rest of a profile.
    pack: { ...p, installedBy: p.installedBy ? people[p.installedBy]?.name ?? null : null },
    card: after.find((c) => c.installId === p.id) ?? null,
    updates: updates.filter((u) => u.installId === p.id).map((u) => u.version),
    withdrawn: withdrawn.find((w) => w.installId === p.id)?.reason ?? null,
    report: reports.find((r) => r.installId === p.id)?.address ?? null,
  }));
  if (!read?.ok) return (
    <div className="layout-wide space-y-4">
      <TrailName name={mine[0]!.name} />
      <h1 className="text-2xl font-[650] tracking-tight">{mine[0]!.name}</h1>
      <p role="status" className="text-sm">The Marketplace&rsquo;s page of this Starter Kit cannot be shown right now. What you installed is below.</p>
      <ul aria-label="In this Workspace" className="space-y-3">
        {installs.map(({ pack, card, updates, withdrawn, report }) => (
          <InstalledPanel key={pack.id} pack={pack} manages card={card} includedUpdate={null} marketplaceUpdates={updates} withdrawn={withdrawn} report={report} viewer={actor.personId} practice={practice} />
        ))}
      </ul>
    </div>
  );
  const { url } = marketplaceConfig(settings);
  return (
    <div className="layout-wide">
      <KitPage listing={listing} read={"solution" in read ? { solution: read.solution } : { preview: read.preview }} partner={read.partner} fromPartner={read.fromPartner} terms={read.terms} flows={read.flows}
        page={url ? new URL(`packs/${id}`, url).href : undefined}
        installs={installs}
        viewer={actor.personId} numberStyle={numberStyle} practice={practice} favourite={favourites.includes(id)} />
    </div>
  );
}
