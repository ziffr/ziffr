// The Partner Library (spec 0005; GLOSSARY: Partner Library, Partner Kit, Kit Code, Kit Offer): a partner's kits and their
// versions, its Kit Code, its clients and what each was offered. For Owners and Admins of a Workspace with the partner
// features. Without them they see what is still out, only to take it down.
// Visibility: a client shows as its name and the offers to it, nothing it holds.
import { redirect } from "next/navigation";
import { hasPartnerFeatures, keptLibrary, listKitClients, listKitLibrary } from "@ziffr/ee-partner-kits";
import { FormPage, PageCard } from "@/components/page-templates";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { day } from "../dates";
import { Clients, KitCode, Kits } from "./library";

export const metadata = { title: "Partner Library" };

export default async function LibraryPage() {
  const actor = await currentActor();
  if (await isDemo() || (actor.role !== "owner" && actor.role !== "admin")) redirect("/developer");
  const [partner, left] = await Promise.all([hasPartnerFeatures(actor), keptLibrary(actor)]);
  if (!partner && !left.any) redirect("/developer");
  const kept = !partner;
  const [kits, clients] = await Promise.all([listKitLibrary(actor, { kept }), listKitClients(actor, { kept })]);
  const connected = clients.map((c) => ({ id: c.connectionId, name: c.client }));
  return (
    <FormPage title="Partner Library" sub={kept ? "The partner features are off. You can still take down what is out." : "Your Starter Kits, and who you offered them to."}>
      <PageCard title="Your Kit Code">
        <KitCode kept={kept} working={left.code} />
      </PageCard>
      <PageCard title="Your Starter Kits">
        <Kits kits={kits.map((k) => ({ id: k.id, name: k.name, versions: k.versions.map((v) => ({ id: v.id, version: v.version, added: day(v.addedAt), flows: v.flows })) }))} clients={connected} kept={kept} />
      </PageCard>
      <PageCard title="Your clients">
        <Clients kept={kept} clients={clients.map((c) => ({ id: c.connectionId, name: c.client, added: day(c.addedAt), offers: c.offers.map((o) => ({ id: o.id, name: o.name, version: o.version, state: o.state, at: day(o.decidedAt ?? o.offeredAt) })) }))} />
      </PageCard>
    </FormPage>
  );
}
