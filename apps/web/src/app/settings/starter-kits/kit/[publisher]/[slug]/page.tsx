// A Marketplace Starter Kit's own page (specs 0072 and 0143; GLOSSARY: Starter Kit, Marketplace). Only Owners and
// Admins find Starter Kits, never in the demo, and only while the connection is on: everyone else is sent to the list,
// which shows them what they may see. The address is untrusted: the id and words go to the core, which checks them.
import { notFound, redirect } from "next/navigation";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { getProfileMap } from "@/lib/data";
import { listInstalledPacks } from "@ziffr/core/packs";
import { findPacks, marketplaceConfig, marketplaceOn, marketplaceReportLinks, marketplaceUpdates, marketplaceWithdrawals, readMarketplacePack, searchMarketplace } from "@ziffr/core/marketplace";
import { settingsInEffect } from "@ziffr/core/settings-in-effect";
import { numberStyleOf } from "@ziffr/core/workspace-settings";
import { offersMadeUpNumbers } from "@ziffr/core/practice-fill";
import { packCards } from "@ziffr/core/pack-after-card";
import { listKitFavourites } from "@ziffr/core/kit-favourites";
import { KitPage } from "../../../kit-page";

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
  // The newest list first; a kit beyond it is found by its name. Listing it is also what lets its pictures be fetched.
  const newest = await findPacks(actor, "");
  let listing = newest.reachable ? newest.packs.find((p) => p.id === id) : undefined;
  if (!listing && newest.reachable) listing = (await searchMarketplace(actor, q || slug.replaceAll("-", " ")).catch(() => [])).find((p) => p.id === id);
  if (!listing) notFound();
  const [read, installed, numberStyle, people, updates, reports, withdrawn, practice, after, favourites, settings] = await Promise.all([
    readMarketplacePack(actor, id, listing.version), listInstalledPacks(actor), numberStyleOf(actor.workspaceId), getProfileMap(),
    marketplaceUpdates(actor), marketplaceReportLinks(actor), marketplaceWithdrawals(actor), offersMadeUpNumbers(actor), packCards(actor), listKitFavourites(actor), settingsInEffect(),
  ]);
  if (!read.ok) return <p className="p-4 text-sm">The Marketplace&rsquo;s file is not a Starter Kit Ziffr can install: {read.problems[0]?.message}</p>;
  const { url } = marketplaceConfig(settings);
  const mine = installed.filter((p) => p.packId === id);
  return (
    <div className="layout-wide">
      <KitPage listing={listing} read={"solution" in read ? { solution: read.solution } : { preview: read.preview }} partner={read.partner} fromPartner={read.fromPartner} terms={read.terms}
        page={url ? new URL(`packs/${id}`, url).href : undefined}
        installs={mine.map((p) => ({
          // Only the installer's name goes to the browser, never the rest of a profile.
          pack: { ...p, installedBy: p.installedBy ? people[p.installedBy]?.name ?? null : null },
          card: after.find((c) => c.installId === p.id) ?? null,
          updates: updates.filter((u) => u.installId === p.id).map((u) => u.version),
          withdrawn: withdrawn.find((w) => w.installId === p.id)?.reason ?? null,
          report: reports.find((r) => r.installId === p.id)?.address ?? null,
        }))}
        viewer={actor.personId} numberStyle={numberStyle} practice={practice} favourite={favourites.includes(id)} />
    </div>
  );
}
