"use server";
// Groups and Contacts (GLOSSARY: Group, Contact). Thin calls into the core (@ziffr/core/team), which lets owners and
// admins manage both, inside their own Workspace.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { attemptAsVisitor } from "@/lib/demo-write";
import * as team from "@ziffr/core/team";
import * as inv from "@ziffr/core/invitations";
import * as pending from "@ziffr/core/invitation-shares";
import type { ObjectType } from "@ziffr/core/access";
import type { ShareRole } from "@ziffr/core/types";
import { inviteGate } from "@ziffr/core/invite-gate";
import * as clock from "@ziffr/core/workspace-clock";
import { removeMember } from "@ziffr/core/handover";
import { signedIn } from "@/lib/auth";
import { SITE_URL } from "@/lib/sign-in";
import type { WorkspaceRoleName } from "@ziffr/core/actor";

const done = () => revalidatePath("/", "layout");

/** Creates a Group. */
export async function createGroup(name: string) {
  return attemptAsVisitor("team-actions:createGroup", async () => {
    await team.createGroup(await currentActor(), String(name ?? ""));
    done();
  });
}

/** Renames a Group (not Everyone). */
export async function renameGroup(id: number, name: string) {
  return attemptAsVisitor("team-actions:renameGroup", async () => {
    await team.renameGroup(await currentActor(), Number(id), String(name ?? ""));
    done();
  });
}

/** Deletes a Group: what was shared with it stops being shared; threads limited to it become readable by everyone. */
export async function deleteGroup(id: number) {
  return attemptAsVisitor("team-actions:deleteGroup", async () => {
    await team.deleteGroup(await currentActor(), Number(id));
    done();
  });
}

/** Puts a member into a Group or takes them out. */
export async function setMember(groupId: number, userId: string, member: boolean) {
  return attemptAsVisitor("team-actions:setMember", async () => {
    await team.setGroupMember(await currentActor(), Number(groupId), String(userId), Boolean(member));
    done();
  });
}

/** Adds a Contact: someone without a login who submits values by Slack, email or the form. */
export async function addContact(input: { name: string; email?: string; slackHandle?: string; phone?: string }) {
  return attempt(async () => {
    await team.addContact(await currentActor(), {
      name: String(input?.name ?? ""), email: String(input?.email ?? ""), slackHandle: String(input?.slackHandle ?? ""), phone: String(input?.phone ?? ""),
    });
    done();
  });
}

/** Removes a Contact. Their values and history stay; their Tokens stop working at once. */
export async function removeContact(personId: string) {
  return attempt(async () => {
    await team.removeContact(await currentActor(), String(personId));
    done();
  });
}

/** Invites someone by email with a role (a Contact keeps their history). Ziffr emails the link once mail is set up
 * (spec 0004); the link is returned too, for sending it some other way, with whether the email really went out. */
export async function inviteMember(input: { email: string; role: WorkspaceRoleName; contactPersonId?: string | null }) {
  return attempt(async () => {
    const { token, emailed } = await inv.inviteByEmail(await currentActor(), { email: String(input?.email ?? ""), role: input?.role, contactPersonId: input?.contactPersonId ?? null });
    done();
    return { link: `${SITE_URL}/invite/${token}`, emailed };
  });
}

/** Invites someone as a Member or Guest and shares one Metric, dashboard or deck with them in one step (the Share panel): the Share takes effect when they accept. */
export async function inviteAndShare(input: { email: string; role: "member" | "guest"; type: ObjectType; id: number; access: ShareRole }) {
  return attempt(async () => {
    const { token, emailed } = await inv.inviteAndShare(await currentActor(), { email: String(input?.email ?? ""), role: input?.role, type: input?.type, id: Number(input?.id), access: input?.access });
    done();
    return { link: `${SITE_URL}/invite/${token}`, emailed };
  });
}

/** Takes back a Share that waits for an invitation to be accepted (the invitation stays). */
export async function withdrawPendingShare(id: number) {
  return attempt(async () => {
    await pending.withdrawPendingShare(await currentActor(), Number(id));
    done();
  });
}

/** Whether the person can invite somebody now, and if not, why: read by an invite form, and again while it is closed. */
export async function inviteGateNow() {
  return attempt(async () => inviteGate(await currentActor()));
}

/** Sets the workspace's time zone and the hour its Workflows run (spec 0005). */
export async function setWorkspaceClock(input: { timeZone: string; runHour: number; weekStart: number }) {
  return attempt(async () => {
    await clock.setWorkspaceClock(await currentActor(), { timeZone: String(input?.timeZone ?? ""), runHour: Number(input?.runHour), weekStart: Number(input?.weekStart) });
    done();
  });
}

/** Emails an open invitation again. */
export async function resendInvitation(id: number) {
  return attempt(async () => {
    await inv.resendInvitation(await currentActor(), Number(id));
    done();
  });
}

/** Invites the people of an imported Workspace Export (Owner only): releases their held invitations and emails each. */
export async function inviteEveryone() {
  return attempt(async () => {
    const r = await inv.inviteEveryone(await currentActor());
    done();
    return r;
  });
}

/** Changes the role a held invitation of an imported file will be sent with (Owner only). */
export async function setHeldRole(id: number, role: WorkspaceRoleName) {
  return attempt(async () => {
    await inv.setHeldRole(await currentActor(), Number(id), role);
    done();
  });
}

/** A link anyone with it can join by, as Member or Guest, for 7 days. */
export async function createInviteLink(role: "member" | "guest") {
  return attempt(async () => {
    const token = await inv.createInviteLink(await currentActor(), role);
    done();
    return `${SITE_URL}/invite/${token}`;
  });
}

/** Revokes an invitation. */
export async function revokeInvitation(id: number) {
  return attempt(async () => {
    await inv.revokeInvitation(await currentActor(), Number(id));
    done();
  });
}

/** Changes a member's role. */
export async function changeRole(personId: string, role: WorkspaceRoleName) {
  return attempt(async () => {
    await inv.setRole(await currentActor(), String(personId), role);
    done();
  });
}

/** Transfers the signed-in Owner's ownership to an Admin or Member, who becomes Owner; the Owner becomes an Admin. */
export async function transferOwnership(personId: string) {
  return attempt(async () => {
    await inv.transferOwnership(await currentActor(), String(personId));
    done();
  });
}

/** Switches domain joining on (for the Owner's own verified domain) or off. */
export async function setDomainJoining(on: boolean) {
  return attempt(async () => {
    const who = await signedIn();
    await inv.setJoinDomain(await currentActor(), who?.verifiedEmail ?? null, Boolean(on));
    done();
  });
}

/** Approves or declines a request to join. */
export async function decideJoin(id: number, approve: boolean) {
  return attempt(async () => {
    await inv.decideJoinRequest(await currentActor(), Number(id), Boolean(approve));
    done();
  });
}

/** Removes a member and hands everything they own to a successor; their Tokens, shares and keys end. */
export async function removeMemberWithHandover(personId: string, successorId: string) {
  return attempt(async () => {
    const result = await removeMember(await currentActor(), String(personId), String(successorId));
    done();
    return { recheckFailed: result.recheckFailed };
  });
}
