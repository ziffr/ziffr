// The notice that a Kit Offer (GLOSSARY: Kit Offer) is waiting: the Owners and Admins of the Workspace offered to are told,
// each by their own Delivery Preference. Visibility: it names the Starter Kit, its version, who offers it and the reader's
// own Workspace, never anything of the kit's contents.
import { db } from "./db";
import { deliverNotice } from "./deliveries";
import { headerSafe } from "./mail";
import { unlinked } from "./mail-links";
import { isPracticeOrShowcase } from "./practice";
import { DEMO_WORKSPACE_ID } from "./team";
import { trialEnded } from "./trials";
import { workspaceNameValue } from "./workspace-name-value";

/** The start of the mark on these Deliveries; the Access Key's id follows, so each key is counted by itself. */
const REF = "kit_offer:";
/** The most such notices one person gets through one Access Key in a day, so that offering in turn cannot fill a mailbox. */
export const MAX_OFFER_NOTICES_A_DAY = 5;
/** The most such notices one person gets about one Workspace in a day, from all keys together. */
export const MAX_OFFER_NOTICES_A_DAY_ALL = 15;

/** Who offers what to whom. `name`, `version` and `from` (the Access Key's name) are other people's words. */
export type KitOfferNotice = { workspaceId: string; keyId: number; name: string; version: string; from: string };

/** Tells the Owners and Admins that an offer waits. Call it only for a kit of which no offer was waiting already. Never fails: the offer stands. */
export async function tellManagersOfKitOffer(offer: KitOfferNotice): Promise<void> {
  try {
    const ws = offer.workspaceId;
    if (ws === DEMO_WORKSPACE_ID || (await isPracticeOrShowcase(ws)) || (await trialEnded(ws))) return;
    const [managers, stopped, workspace] = await Promise.all([
      db().from("memberships").select("user_id").eq("workspace_id", ws).in("role", ["owner", "admin"]).throwOnError(),
      // Someone who stopped requests by email gets no notice either (reply-notices.ts).
      db().from("email_opt_outs").select("person_id").eq("workspace_id", ws).throwOnError(),
      db().from("workspaces").select("name").eq("id", ws).single().throwOnError(),
    ]);
    const out = new Set((stopped.data ?? []).map((r) => r.person_id as string));
    const said = (s: string) => unlinked(headerSafe(s));
    // A Workspace's name may hold no web address, not even a bare domain: mail and chat would make it a link.
    const workspaceSaid = (s: unknown, none: string) => {
      const value = workspaceNameValue(s);
      return value === workspaceNameValue("") ? none : said(value);
    };
    const [from, name, version] = [workspaceSaid(offer.from, "Your Access Key"), said(offer.name), said(offer.version)];
    const to = workspaceSaid(workspace.data!.name, "your workspace");
    const ref = `${REF}key:${offer.keyId}`;
    const day = new Date(Date.now() - 86_400_000).toISOString();
    for (const { user_id: person } of (managers.data ?? []) as { user_id: string }[]) {
      if (out.has(person)) continue;
      // Count and insert are two steps, so offers sent at the same moment can pass the caps by a few. One step would need the
      // insert (sealed words, Quiet Hours; deliveries.ts) rebuilt in the database.
      const told = () => db().from("deliveries").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("recipient_id", person).gt("created_at", day);
      const [here, all] = await Promise.all([told().eq("external_ref", ref).throwOnError(), told().like("external_ref", `${REF}%`).throwOnError()]);
      if ((here.count ?? 0) >= MAX_OFFER_NOTICES_A_DAY || (all.count ?? 0) >= MAX_OFFER_NOTICES_A_DAY_ALL) continue;
      await deliverNotice(ws, {
        recipientId: person, senderId: null, ref, queue: true, link: "/kit-offers",
        subject: `${from} offers you a Starter Kit`,
        text: `${from} offers ${to} the Starter Kit "${name}", version ${version}.\nNothing is installed yet. An Owner or Admin can look at it in Ziffr and accept or decline it.`,
      });
    }
  } catch (e) {
    console.error("The notice of a Kit Offer could not be sent.", e instanceof Error ? e.message : e);
  }
}
