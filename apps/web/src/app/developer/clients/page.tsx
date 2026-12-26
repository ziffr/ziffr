// The partner's clients (spec 0005, ticket T18; GLOSSARY: Developer area, Kit Connection, Remote Client, Server Section):
// those connected on this Ziffr and those on other Installations. For Owners and Admins of a Workspace with the partner
// features; without them they see what is kept, only to remove it.
// Visibility: a client shows as its name, its address and what became of the offers to it. No key reaches the browser.
import Link from "next/link";
import { redirect } from "next/navigation";
import { hasPartnerFeatures, keptLibrary, listKitClients, listKitLibrary, listRemoteClients, REMOTE_PROBLEM_WORDS } from "@ziffr/ee-partner-kits";
import { FormPage, PageCard } from "@/components/page-templates";
import { buttonVariants } from "@/components/ui/button";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { day } from "../dates";
import { AddClient, RemoteClients } from "./clients";

export const metadata = { title: "Your clients" };

const STATE = { open: "Waiting", accepted: "Accepted", declined: "Declined", withdrawn: "Withdrawn" } as const;

export default async function ClientsPage() {
  const actor = await currentActor();
  if (await isDemo() || (actor.role !== "owner" && actor.role !== "admin")) redirect("/developer");
  const [partner, left] = await Promise.all([hasPartnerFeatures(actor), keptLibrary(actor)]);
  if (!partner && !left.any) redirect("/developer");
  const kept = !partner;
  const [here, elsewhere, kits] = await Promise.all([listKitClients(actor, { kept }), listRemoteClients(actor, { kept }), listKitLibrary(actor, { kept })]);
  const versions = kits.flatMap((k) => k.versions.map((v) => ({ id: v.id, label: `${k.name} ${v.version}` })));
  return (
    <FormPage title="Your clients" sub={kept ? "The partner features are off. You can still remove what is kept." : "Every client, on this Ziffr and on others."}>
      <PageCard title="On this Ziffr" action={<Link href="/developer/library" className={buttonVariants({ variant: "outline", className: "max-sm:h-11" })}>Offer in the library</Link>}>
        {here.length === 0 ? (
          <p className="text-sm text-muted-foreground">No client has added you with your Kit Code.</p>
        ) : (
          <ul className="divide-y divide-border">
            {here.map((c) => (
              <li key={c.connectionId} className="py-2 text-sm">
                <p className="break-words font-medium">{c.client} <span className="text-xs font-normal text-muted-foreground">since {day(c.addedAt)}</span></p>
                {c.offers[0] && <p className="break-words text-muted-foreground">Last offer: {c.offers[0].name} <span className="fig">{c.offers[0].version}</span>, {STATE[c.offers[0].state]}</p>}
              </li>
            ))}
          </ul>
        )}
      </PageCard>
      <PageCard title="On other Installations">
        <RemoteClients
          kept={kept}
          versions={versions}
          clients={elsewhere.map((c) => ({
            id: c.id, name: c.name, address: c.address, checked: c.checkedAt ? day(c.checkedAt) : null,
            problem: c.problem ? REMOTE_PROBLEM_WORDS[c.problem] : null,
            offers: c.offers.slice(0, 10).map((o) => ({ id: o.id, name: o.name, version: o.version, state: STATE[o.state], at: day(o.decidedAt ?? o.offeredAt) })),
          }))}
        />
      </PageCard>
      {!kept && (
        <PageCard title="Add a client on another Installation">
          <AddClient />
        </PageCard>
      )}
    </FormPage>
  );
}
