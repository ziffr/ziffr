"use server";
// Server actions of the Developer area (GLOSSARY: Developer area, Partner Library, Kit Connection, Kit Offer). Each only
// calls ee/partner-kits, which checks who asks, the plan and every id and file again.
import { revalidatePath } from "next/cache";
import {
  acceptKitOffer, addKitConnection, addKitVersion, applyKit, declineKitOffer, dropKitCode, endKitConnection, kitCode, previewKitOffer, removeKitVersion,
  withdrawKitOffer, downloadFlow, addRemoteClient, checkRemoteClient, offerToRemoteClient, removeRemoteClient,
} from "@ziffr/ee-partner-kits";
import { attempt } from "@/lib/action-result";
import { currentActor } from "@/lib/viewer";

/** Runs one change and refreshes the Developer pages. */
const change = <T,>(run: (actor: Awaited<ReturnType<typeof currentActor>>) => Promise<T>) => attempt(async () => {
  const done = await run(await currentActor());
  revalidatePath("/developer", "layout");
  return done;
});

/** Adds a partner by its Kit Code. */
export async function addPartner(code: string) { return change((a) => addKitConnection(a, code)); }
/** Ends a connection, from either side. */
export async function endConnection(id: string) { return change((a) => endKitConnection(a, id)); }
/** What accepting an offer would do; nothing is written. */
export async function previewOffer(id: string) { return attempt(async () => previewKitOffer(await currentActor(), id)); }
/** Installs or updates what an offer brings, after its confirmations. */
export async function acceptOffer(id: string, confirmed: { unsigned: boolean; assistantTexts: boolean; flows?: boolean }) {
  return attempt(async () => {
    const done = await acceptKitOffer(await currentActor(), id, { unsigned: confirmed?.unsigned === true, assistantTexts: confirmed?.assistantTexts === true, flows: confirmed?.flows === true });
    revalidatePath("/", "layout");
    return done;
  });
}
/** Declines an offer. */
export async function declineOffer(id: string) { return change((a) => declineKitOffer(a, id)); }
/** Makes this Workspace's Kit Code, or reads the one it has. */
export async function makeKitCode() { return change((a) => kitCode(a)); }
/** Stops the Kit Code working. */
export async function stopKitCode() { return change((a) => dropKitCode(a)); }
/** Adds a Starter Kit file to the Partner Library. */
export async function addToLibrary(text: string, flows?: Record<string, string>) { return change((a) => addKitVersion(a, text, flows)); }
/** One accepted flow's file, for the person to import into n8n. */
export async function downloadKitFlow(offerId: string, file: string) { return attempt(async () => downloadFlow(await currentActor(), offerId, file)); }
/** Removes one version from the library. */
export async function removeFromLibrary(versionId: string) { return change((a) => removeKitVersion(a, versionId)); }
/** Offers a version of the library to a client. */
export async function offerToClient(versionId: string, connectionId: string) { return change((a) => applyKit(a, versionId, connectionId)); }
/** Takes back a waiting offer. */
export async function withdrawOffer(offerId: string) { return change((a) => withdrawKitOffer(a, offerId)); }
/** Keeps a client of another Installation; its key is sealed by the core and never comes back. */
export async function addClientElsewhere(input: { name: string; address: string; key: string }) { return change((a) => addRemoteClient(a, input)); }
/** Asks that client's Ziffr what became of the offers. */
export async function checkClientElsewhere(id: string) { return change((a) => checkRemoteClient(a, id)); }
/** Offers a version of the library to that client. */
export async function offerElsewhere(versionId: string, clientId: string) { return change((a) => offerToRemoteClient(a, versionId, clientId)); }
/** Forgets that client and its key. */
export async function removeClientElsewhere(id: string) { return change((a) => removeRemoteClient(a, id)); }
