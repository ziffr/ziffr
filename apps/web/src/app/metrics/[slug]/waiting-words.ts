// Who is named for a Metric and not asked yet (GLOSSARY: Waiting Submitter), in words: on the Metric's page.
import type { WaitingPerson } from "@ziffr/core/waiting-submitters";

const list = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** The words after saving, for the owner and Editors; empty where nobody waits. `owner` is who reads them. */
export function waitingNote(waiting: WaitingPerson[], owner: boolean): string {
  const names = (state: WaitingPerson["state"]) => waiting.filter((w) => w.state === state).map((w) => w.name);
  const held = names("waiting");
  const invited = names("invited");
  const unsent = names("unsent");
  return [
    held.length ? `${list(held)} ${held.length === 1 ? "is" : "are"} written down and will be asked once ${owner ? "you have sent one value of your own" : "the Workspace\u2019s Owner has sent one value of their own"}. This keeps trials from being used to send unwanted mail.` : "",
    invited.length ? `${list(invited)} ${invited.length === 1 ? "has" : "have"} an invitation and will be asked after accepting it.` : "",
    unsent.length ? `The invitation to ${list(unsent)} could not be emailed, so ${unsent.length === 1 ? "they are not" : "none of them is"} asked yet. An Owner or Admin can send it again under Members and Groups; asking follows once it is accepted.` : "",
  ].filter(Boolean).join(" ");
}

/** What the Who submits box says beside a person not asked yet. */
export const WAITING_STATE: Record<WaitingPerson["state"], string> = { waiting: "Waiting, not asked yet", invited: "Invited, asked after accepting", unsent: "Invitation email not sent" };

/** On the confirmation: what each person named joins as, and whose invitation could not be emailed. */
export function joiningNote(people: { name: string; role: "member" | "guest" | "admin" | "owner"; emailFailed: boolean }[]): string {
  return people.map((p) => {
    const joins = `${p.name} will join as ${{ member: "a Member", guest: "a Guest", admin: "an Admin", owner: "an Owner" }[p.role]}`;
    return p.emailFailed ? `${joins}, but the invitation could not be emailed. An Owner or Admin can send it again under Members and Groups.` : `${joins}.`;
  }).join(" ");
}
