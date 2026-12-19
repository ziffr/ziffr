// The Organisation Log in plain words (GLOSSARY: Organisation Log; spec 0114). Pure: one function words each kind in everyday English,
// so the screen and any later export say the same thing. It reads only the small facts a log line holds (counts, a role, a flag).
import type { OrganisationLogKind } from "./organisation-log";

/** What a shown line holds that the words need: names already resolved, details already cut to counts, a role and flags. */
export type OrganisationLogWords = { kind: OrganisationLogKind; actor: string | null; subject: string | null; workspace: string | null; workspaces?: number; addresses?: number; invited?: number; failed?: number; role?: string; note?: boolean; removed?: boolean };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const inWorkspace = (w: string | null) => (w ? ` in ${w}` : "");

/** One sentence for one line of the Organisation Log, e.g. "Anna Weber blocked Ben Ortiz in 2 Workspaces." */
export function wordOrganisationLogLine(l: OrganisationLogWords): string {
  const who = l.actor ?? "Someone";
  const whom = l.subject ?? "someone";
  switch (l.kind) {
    case "Admin added": return `${who} made ${whom} an Organisation Admin.`;
    case "Admin left": return `${whom} stepped down as an Organisation Admin.`;
    case "Person blocked": return `${who} blocked ${whom}${l.workspaces !== undefined ? ` in ${plural(l.workspaces, "Workspace", "Workspaces")}` : ""}${l.note ? ", with a note" : ""}.`;
    case "Person unblocked": return `${who} unblocked ${whom}${l.workspaces !== undefined ? ` in ${plural(l.workspaces, "Workspace", "Workspaces")}` : ""}.`;
    case "Add request filed": return `${who} asked for ${l.addresses !== undefined ? plural(l.addresses, "person", "people") : "people"} to be added${inWorkspace(l.workspace)}${l.role ? ` as ${l.role}` : ""}.`;
    case "Add request approved": return `${who} approved a request${l.subject ? ` from ${whom}` : ""}${inWorkspace(l.workspace)}${l.addresses !== undefined ? ` for ${plural(l.addresses, "person", "people")}` : l.invited !== undefined ? `: ${plural(l.invited, "invitation", "invitations")} sent` : ""}${l.failed ? `, ${l.failed} could not be sent` : ""}.`;
    case "Add request declined": return `${who} declined a request${l.subject ? ` from ${whom}` : ""}${inWorkspace(l.workspace)}.`;
    case "Add request withdrawn": return `${who} withdrew a request${inWorkspace(l.workspace)}.`;
    case "Adding without asking on": return `${who} switched on adding people without asking${inWorkspace(l.workspace)}.`;
    case "Adding without asking off": return `${who} switched off adding people without asking${inWorkspace(l.workspace)}.`;
    case "Removal request filed": return `${who} asked the Owners to remove ${whom}${l.workspaces !== undefined ? ` from ${plural(l.workspaces, "Workspace", "Workspaces")}` : ""}.`;
    case "Removal request withdrawn": return `${who} withdrew a request to remove ${whom}${inWorkspace(l.workspace)}.`;
    case "Removal request answered": return l.removed === false ? `${who} said not now to removing ${whom}${inWorkspace(l.workspace)}.` : `${who} removed ${whom}${inWorkspace(l.workspace)} after the request.`;
    case "Removed now": return `${who} removed ${whom}${inWorkspace(l.workspace)} at once.`;
    case "Billing offered": return `${who} offered ${whom} to take over billing.`;
    case "Billing accepted": return `${who} took over billing.`;
    case "Billing declined": return `${who} said no to taking over billing.`;
    case "Billing offer withdrawn": return `${who} withdrew the offer of billing to ${whom}.`;
    case "Billing default changed": return `${whom} no longer holds billing; the first Organisation Admin does.`;
    case "Billing taken by first buyer": return `${who} became the Billing Owner by buying the Plan.`;
    case "Model Key set": return `${who} set the Organisation's key for Ask Ziffr.`;
    case "Model Key removed": return `${who} removed the Organisation's key for Ask Ziffr.`;
    case "Model Key copied": return `${who} copied the Organisation's key for Ask Ziffr${inWorkspace(l.workspace)}.`;
    default: return `${who}: ${l.kind}.`;
  }
}
