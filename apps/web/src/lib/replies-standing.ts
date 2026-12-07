// How Replies by email stands on the Installation settings pages (spec 0083, #2186; GLOSSARY: Installation Settings,
// Mailbox): one status over the two ways, the Mailbox and the signed forward. Reading only; nothing here changes how a
// reply is received. It takes the core's two sections as they are, which carry no secret value.
import type { SectionView } from "@ziffr/core/installation-settings";

/** The two ways replies come back. */
export type RepliesWay = "mailbox" | "forward";

/** Said where a Mailbox is the way but the forwarding settings are missing: Ziffr puts a reply address on its emails
 * only with a domain for replies and a signing secret saved (`inboundEnabled`), also when the address then used is the
 * Mailbox's. Delete this, and its uses, once a Mailbox alone switches replies on. */
export const MAILBOX_ALONE_GAP = "For now a mailbox alone does not switch replies on: Ziffr puts a reply address on its emails only when a domain for replies and a signing secret are saved too, under Forwarding by a mail provider. With a mailbox saved, those addresses are the mailbox's.";

const anySet = (s: SectionView) => s.settings.some((x) => !x.confirmedOnly && (x.source === "page" || x.source === "server" || x.source === "cloud"));

/** The status of the whole section. `replies.working` is the core's word on whether emails get a reply address at
 * all; a Mailbox that is set up wins over the forwarding domain for that address. `way` is the one to show first. */
export function repliesStanding(replies: SectionView, mailbox: SectionView): { word: "Off" | "Not working" | "Working by mailbox" | "Working by forwarding"; working: boolean; way: RepliesWay } {
  if (replies.working) return mailbox.working ? { word: "Working by mailbox", working: true, way: "mailbox" } : { word: "Working by forwarding", working: true, way: "forward" };
  const forwardOnly = !anySet(mailbox) && anySet(replies);
  return { word: anySet(mailbox) || anySet(replies) ? "Not working" : "Off", working: false, way: forwardOnly ? "forward" : "mailbox" };
}
