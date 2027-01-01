// What New metric says about each person named as a Submitter (GLOSSARY: Submitter, Contact, Waiting Submitter).
import type { AddedPerson, PeopleOutlook } from "@ziffr/core/waiting-submitters";

/** What saving will do for a new name and address. */
export function newPersonOutcome(email: string, outlook: PeopleOutlook | undefined): AddedPerson["outcome"] {
  const trial = outlook?.trial;
  if (!trial) return "asked";
  const colleague = trial.companyDomain !== null && email.trim().toLowerCase().split("@").pop() === trial.companyDomain;
  return colleague ? "invited_and_asked" : trial.open ? "invited" : "waiting";
}

/** The sentence for one person. No address in it. */
export function personWords(name: string, outcome: AddedPerson["outcome"]): string {
  if (outcome === "asked") return `${name} is asked for the value when you save.`;
  if (outcome === "invited_and_asked") return `${name} gets an invitation and a request for the value when you save.`;
  if (outcome === "invited") return `${name} gets an invitation when you save, and is asked for the value after accepting it.`;
  if (outcome === "waiting") return `${name} is written down and will be asked later.`;
  return `${name} is added. Nothing is sent.`;
}
