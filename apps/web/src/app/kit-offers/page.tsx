// Kit offers (spec 0005; GLOSSARY: Kit Offer): for Owners and Admins, the Kit Offers waiting in this Workspace and the flows
// of the Starter Kits it accepted. Everything shown is this Workspace's own; the core checks who asks again.
import { redirect } from "next/navigation";
import { listAcceptedFlows, waitingOfferFlows } from "@ziffr/core/kit-flows";
import { listKitOffers } from "@ziffr/core/kit-offers";
import { numberStyleOf } from "@ziffr/core/workspace-settings";
import { FormPage, PageCard } from "@/components/page-templates";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { AcceptedFlows } from "./accepted-flows";
import { day } from "./dates";
import { Offers } from "./offers";

export const metadata = { title: "Kit offers" };

export default async function KitOffersPage() {
  const actor = await currentActor();
  if (await isDemo() || (actor.role !== "owner" && actor.role !== "admin")) redirect("/settings");
  const [offers, numberStyle, flows, accepted] = await Promise.all([listKitOffers(actor), numberStyleOf(actor.workspaceId), waitingOfferFlows(actor), listAcceptedFlows(actor)]);
  return (
    <FormPage title="Kit offers" sub="Starter Kits offered to your Workspace, and the flows you accepted.">
      <PageCard title="Offered to you">
        <Offers offers={offers.map((o) => ({ id: o.id, name: o.name, version: o.version, from: `your Access Key “${o.key}”`, offered: day(o.offeredAt), flows: flows[o.id] ?? [] }))} viewer={actor.personId} numberStyle={numberStyle} />
      </PageCard>
      {accepted.length > 0 && (
        <PageCard title="Flows you accepted" id="flows-you-accepted" className="scroll-mt-20">
          <AcceptedFlows kits={accepted.map((k) => ({ ...k, flows: k.flows.map((f) => ({ ...f, installed: f.installed && { ...f.installed, reportedAt: day(f.installed.reportedAt) } })) }))} />
        </PageCard>
      )}
    </FormPage>
  );
}
