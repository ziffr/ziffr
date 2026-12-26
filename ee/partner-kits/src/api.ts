// Partner Kits for programs and assistants (GLOSSARY: Partner Library, Kit Offer, Access Key): an Access Key acts as its
// creator through the very functions the screens call, so the same Owner or Admin rule and partner features apply. There
// is deliberately nothing that accepts or declines an offer: accepting installs content and stays with a person in Ziffr.
// Visibility: names, versions and states only, never what a Starter Kit holds.
import { assertScope, creatorOf, type KeyActor, type Scope } from "@ziffr/core/actor";
import { auditedAsKey } from "@ziffr/core/audit-log";
import { applyKit, listKitLibrary } from "./library";
import { listKitClients, listKitOffers, type KitOfferFacts } from "./offers";
import { listRemoteClients, offerToRemoteClient } from "./remote-clients";

function acting<T>(actor: KeyActor, scope: Scope, work: (creator: ReturnType<typeof creatorOf>) => Promise<T>): Promise<T> {
  assertScope(actor, scope);
  return auditedAsKey(Number(actor.key.id), () => work(creatorOf(actor)));
}

const offer = (o: KitOfferFacts) => ({ id: o.id, kit: o.packId, name: o.name, version: o.version, state: o.state, offered_at: o.offeredAt, decided_at: o.decidedAt });

/** The partner's library and its clients with what each was offered (scope partner-kits:read). */
export async function listLibraryForKey(actor: KeyActor) {
  return acting(actor, "partner-kits:read", async (creator) => {
    const [kits, clients, remote] = await Promise.all([listKitLibrary(creator), listKitClients(creator), listRemoteClients(creator)]);
    return {
      kits: kits.map((k) => ({ kit: k.packId, name: k.name, versions: k.versions.map((v) => ({ id: v.id, version: v.version, added_at: v.addedAt })) })),
      clients: [
        ...clients.map((c) => ({ id: c.connectionId, name: c.client, offers: c.offers.map(offer) })),
        // Clients on other Installations, with what was last told; never their key.
        ...remote.map((c) => ({ id: c.id, name: c.name, address: c.address, offers: c.offers.map(offer) })),
      ],
    };
  });
}

/** Offers one version of the library to one client (scope partner-kits:send, a program's own key only). */
export async function offerLibraryKitWithKey(actor: KeyActor, input: { version_id: unknown; client_id: unknown }) {
  return acting(actor, "partner-kits:send", async (creator) => {
    const remote = (await listRemoteClients(creator)).some((c) => c.id === input.client_id);
    return offer(await (remote ? offerToRemoteClient : applyKit)(creator, input.version_id, input.client_id));
  });
}

/** The offers waiting in the key's own Workspace (scope partner-kits:read). */
export async function listWaitingKitOffersForKey(actor: KeyActor) {
  return acting(actor, "partner-kits:read", async (creator) => ({
    offers: (await listKitOffers(creator)).map((o) => ({ id: o.id, kit: o.packId, name: o.name, version: o.version, from: o.partner, offered_at: o.offeredAt })),
  }));
}
