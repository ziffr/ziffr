// The Organisation Log in plain words (GLOSSARY: Organisation Log; spec 0114). Pure: one function words each kind in everyday English,
// so the screen and any later export say the same thing. It reads only the small facts a log line holds (counts, a role, a flag).
import type { OrganisationLogKind } from "./organisation-log";

/** What a shown line holds that the words need: names already resolved, details already cut to counts, a role and flags. */
export type OrganisationLogWords = { kind: OrganisationLogKind; actor: string | null; subject: string | null; workspace: string | null; workspaces?: number; addresses?: number; invited?: number; failed?: number; role?: string; note?: boolean; removed?: boolean;
  /** "Plan changed": the plan's name, whether one is paid for, and a coming change ("" as its plan: the Plan ends). */
  plan?: string; paid?: boolean; comingPlan?: string; comingOn?: string; withdrawn?: boolean };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const inWorkspace = (w: string | null) => (w ? ` in ${w}` : "");

/** One sentence for one line of the Organisation Log, e.g. "Anna Weber blocked Ben Ortiz in 2 Workspaces." */
export function wordOrganisationLogLine(l: OrganisationLogWords): string {
  const who = l.actor ?? "Someone";
  const whom = l.subject ?? "someone";
  switch (l.kind) {
    case "Workspace move offered": return `${who} offered to move ${l.workspace ?? "a Workspace"} to another Organisation.`;
    case "Workspace move withdrawn": return `${who} withdrew the offer to move ${l.workspace ?? "a Workspace"}.`;
    case "Workspace move declined": return `${who} declined the move of ${l.workspace ?? "a Workspace"}.`;
    case "Workspace moved out": return `${who} accepted ${l.workspace ?? "a Workspace"} into another Organisation, on ${whom}'s offer. It is no longer part of this one.`;
    case "Workspace moved in": return `${who} accepted ${l.workspace ?? "a Workspace"} into this Organisation, on ${whom}'s offer.`;
    case "Admin added": return `${who} made ${whom} an Organisation Admin.`;
    case "Admin left": return `${whom} stepped down as an Organisation Admin.`;
    case "Person blocked": return `${who} blocked ${whom}${l.workspaces !== undefined ? ` in ${plural(l.workspaces, "Workspace", "Workspaces")}` : ""}${l.note ? ", with a note" : ""}.`;
    case "Person unblocked": return `${who} unblocked ${whom}${l.workspaces !== undefined ? ` in ${plural(l.workspaces, "Workspace", "Workspaces")}` : ""}.`;
    case "Add request filed": return `${who} asked for ${l.addresses !== undefined ? plural(l.addresses, "person", "people") : "people"} to be added${inWorkspace(l.workspace)}${l.role ? ` as ${l.role.charAt(0).toUpperCase()}${l.role.slice(1)}` : ""}.`;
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
    case "Where used structure viewed": return `${who} looked at the structure of where a Metric is used, without any names.`;
    case "Plan changed": {
      if (l.comingOn) return l.comingPlan ? `The Plan changes to ${l.comingPlan} on ${l.comingOn}.` : `The Plan ends on ${l.comingOn}.`;
      if (l.withdrawn) return "The coming change of the Plan was withdrawn.";
      if (l.plan) return `The Plan is now ${l.plan}.`;
      return l.paid ? "The Organisation now has a paid Plan." : "The Organisation no longer has a Plan.";
    }
    default: return `${who}: ${l.kind}.`;
  }
}
