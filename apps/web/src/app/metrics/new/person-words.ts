// What New metric says about each person named as a Submitter (GLOSSARY: Submitter, Contact, Waiting Submitter).
import type { AddedPerson, InvitedRole, JoinRole, PeopleOutlook } from "@ziffr/core/waiting-submitters";

/** What saving will do for a new name and address. */
export function newPersonOutcome(email: string, outlook: PeopleOutlook | undefined): AddedPerson["outcome"] {
  const trial = outlook?.trial;
  if (!trial) return outlook?.mayAddNew ? "invited_and_asked" : "asked";
  return newPersonRole(email, outlook) === "member" ? "invited_and_asked" : trial.open ? "invited" : "waiting";
}

/** What a new name and address joins as; none where the person saving may not invite. */
export function newPersonRole(email: string, outlook: PeopleOutlook | undefined): JoinRole | undefined {
  if (!outlook?.mayAddNew) return undefined;
  return outlook.companyDomain !== null && email.trim().toLowerCase().split("@").pop() === outlook.companyDomain ? "member" : "guest";
}

/** "a Member" or "a Guest". */
const roleWords = (role: InvitedRole) => ({ member: "a Member", guest: "a Guest", admin: "an Admin", owner: "an Owner" })[role];

/** The sentence for one person. No address in it. `quiet`: the "Ask me every …" box is unticked, so no request is promised. */
export function personWords(name: string, outcome: AddedPerson["outcome"], role?: InvitedRole, quiet = false): string {
  const joins = role ? `${name} will join as ${roleWords(role)}. ` : "";
  return joins + (quiet ? quietWords(name, outcome) : outcomeWords(name, outcome));
}

function quietWords(name: string, outcome: AddedPerson["outcome"]): string {
  if (outcome === "invited_and_asked" || outcome === "invited") return `${name} gets an invitation when you save. No request is sent.`;
  if (outcome === "waiting") return `${name} is written down and will be invited later. No request is sent.`;
  return `${name} is added. No request is sent.`;
}

function outcomeWords(name: string, outcome: AddedPerson["outcome"]): string {
  if (outcome === "asked") return `${name} is asked for the value when you save.`;
  if (outcome === "invited_and_asked") return `${name} gets an invitation and a request for the value when you save.`;
  if (outcome === "invited") return `${name} gets an invitation when you save, and is asked for the value after accepting it.`;
  if (outcome === "waiting") return `${name} is written down and will be asked later.`;
  return `${name} is added. Nothing is sent.`;
}
