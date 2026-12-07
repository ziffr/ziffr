// How Replies by email stands on the Installation settings pages (spec 0083, #2186; GLOSSARY: Installation Settings,
// Mailbox): one status over the two ways, the Mailbox and the signed forward. Reading only; nothing here changes how a
// reply is received. It takes the core's two sections as they are, which carry no secret value.
import type { SectionView } from "@ziffr/core/installation-settings";

/** The two ways replies come back. */
export type RepliesWay = "mailbox" | "forward";

const anySet = (s: SectionView) => s.settings.some((x) => !x.confirmedOnly && (x.source === "page" || x.source === "server" || x.source === "cloud"));

/** The status of the whole section. Either way is enough once mail works; a Mailbox that is set up wins over the
 * forwarding domain for the reply address. `replies.working` says the signed forward is set up, mail included;
 * `mailbox.working` says the Mailbox is, whatever mail does. `way` is the one to show first. */
export function repliesStanding(replies: SectionView, mailbox: SectionView, mailWorks: boolean): { word: "Off" | "Not working" | "Working by mailbox" | "Working by forwarding"; working: boolean; way: RepliesWay } {
  if (mailWorks && mailbox.working) return { word: "Working by mailbox", working: true, way: "mailbox" };
  if (replies.working) return { word: "Working by forwarding", working: true, way: "forward" };
  const forwardOnly = !anySet(mailbox) && anySet(replies);
  return { word: anySet(mailbox) || anySet(replies) ? "Not working" : "Off", working: false, way: forwardOnly ? "forward" : "mailbox" };
}
