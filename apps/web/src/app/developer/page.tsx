// The Developer area (spec 0005; GLOSSARY: Developer area, Kit Connection, Kit Offer): for Owners and Admins, the Kit Offers
// waiting in this Workspace and the partners it has added; with the partner features (or with something of
// theirs still out), the way to the Partner Library.
// Everything shown comes from ee/partner-kits for this Workspace: names of partners and kits, nothing of another Workspace.
import Link from "next/link";
import { redirect } from "next/navigation";
import { hasPartnerFeatures, keptLibrary, listAcceptedFlows, listKitConnections, listKitOffers, waitingOfferFlows } from "@ziffr/ee-partner-kits";
import { numberStyleOf } from "@ziffr/core/workspace-settings";
import { GuideLink } from "@/components/nav-parts";
import { FormPage, PageCard } from "@/components/page-templates";
import { buttonVariants } from "@/components/ui/button";
import { isDemo } from "@/lib/auth";
import { guideHref } from "@/lib/user-guide";
import { currentActor } from "@/lib/viewer";
import { day } from "./dates";
import { Offers, Partners } from "./partners";
import { AcceptedFlows } from "./accepted-flows";

export const metadata = { title: "Developer" };

export default async function DeveloperPage() {
  const actor = await currentActor();
  if (await isDemo() || (actor.role !== "owner" && actor.role !== "admin")) redirect("/settings");
  const [offers, partners, partner, numberStyle, flows, accepted] = await Promise.all([listKitOffers(actor), listKitConnections(actor), hasPartnerFeatures(actor), numberStyleOf(actor.workspaceId), waitingOfferFlows(actor), listAcceptedFlows(actor)]);
  const library = partner || (await keptLibrary(actor)).any;
  return (
    <FormPage title="Developer" sub="Partners, and what they offer you.">
      {library && (
        <PageCard title="Partner Library" action={<Link href="/developer/library" className={buttonVariants({ variant: "outline", className: "max-sm:h-11" })}>Open the library</Link>}>
          <p className="text-sm text-muted-foreground">{partner ? "Keep your own Starter Kits and offer them to your clients." : "The partner features are off. Take down what is still out."}</p>
          {partner && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Link href="/developer/clients" className={buttonVariants({ variant: "outline", className: "max-sm:h-11" })}>Your clients</Link>
              <Link href="/developer/versions" className={buttonVariants({ variant: "outline", className: "max-sm:h-11" })}>Who has which version</Link>
              <Link href="/developer/leads" className={buttonVariants({ variant: "outline", className: "max-sm:h-11" })}>Partner Code and leads</Link>
              <GuideLink href={`${guideHref()}/partner-kits#for-partners`} className="inline-flex min-h-11 items-center px-1 text-sm underline">The guide for partners</GuideLink>
            </div>
          )}
        </PageCard>
      )}
      <PageCard title="Offered to you">
        <Offers offers={offers.map((o) => ({ id: o.id, name: o.name, version: o.version, from: o.viaKey ? `your Access Key “${o.partner}”` : o.partner, offered: day(o.offeredAt), flows: flows[o.id] ?? [] }))} viewer={actor.personId} numberStyle={numberStyle} />
      </PageCard>
      {accepted.length > 0 && (
        <PageCard title="Flows you accepted">
          <AcceptedFlows kits={accepted.map((k) => ({ ...k, flows: k.flows.map((f) => ({ ...f, installed: f.installed && { ...f.installed, reportedAt: day(f.installed.reportedAt) } })) }))} />
        </PageCard>
      )}
      <PageCard title="Your partners">
        <Partners partners={partners.map((p) => ({ id: p.id, name: p.partner, added: day(p.addedAt) }))} />
      </PageCard>
    </FormPage>
  );
}
