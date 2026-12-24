// The figures and the Task that wait for an invitation made by spoken yes (spec 0134, section 4; GLOSSARY: Assistant Proposal,
// Invitation, Figures Message). They leave when the invited address accepts, checked again as the inviter, their connection and the
// joiner are then. Security: all or nothing is checked before the first leaves, they leave at most once, and a stop, an undo or
// "This was not me" drops them (assistant-held.ts). The inviter is told when nothing is sent. The release job picks up what a
// broken-off acceptance left behind (sendWhatStillWaits).
import { assertScope, creatorOf, Forbidden, Refused } from "./actor";
import { actorOfKey, KEY_ROW } from "./access-keys";
import { AskedNotTold, askWithKey, assertMayAsk } from "./api-actions";
import { auditedAsActor } from "./audit-log";
import { assertMayActAfterYes } from "./after-a-yes";
import { figuresHandler } from "./assistant-figures";
import { invitationArgs, type InvitationArgs } from "./assistant-invitation";
import { sendCheckNotice, sendNotSentNotice } from "./assistant-notices";
import { FOLLOW_BROKEN_OFF, unseal } from "./assistant-proposals";
import { db } from "./db";
import type { MailTransport } from "./mail";
import { assertWithinAskLimits } from "./questions";

type Invited = { id: number; workspace_id: string; created_by: string };

/** After this, what waited is too old to leave without being proposed again. */
const TOO_LATE = 24 * 3600_000;

const whatWaits = (args: InvitationArgs) => `${args.figures ? "figures" : ""}${args.figures && args.task ? " and " : ""}${args.task ? "a Task" : ""} for ${args.email}, waiting until they joined.`;

/** Marks what waited as dealt with: it is never picked up again. The mark that it was being sent goes, so that a mark left
 * standing always reads as sending that was broken off. */
async function done(id: string): Promise<void> {
  const { error } = await db().from("assistant_proposals").update({ followed_done_at: new Date().toISOString(), follow_sending_at: null }).eq("id", id);
  if (error) console.error("Assistant Proposals: what waited could not be marked as dealt with.");
}

/** Sends what waited for this invitation, now that `joinerId` has accepted it. Never throws: the joining stands either way. The caller
 * has checked that the joiner is the invited address. `late`: found so long after the joining that it no longer leaves. */
export async function sendWhatWaited(invitation: Invited, joinerId: string, transport?: MailTransport, late = false): Promise<void> {
  try {
    // Claimed in one statement, so two tabs send once, and a stopped or undone invitation is never picked up.
    const { data, error } = await db().from("assistant_proposals").update({ followed_at: new Date().toISOString() })
      .eq("kind", "invitation").eq("made->>invitationId", String(invitation.id)).eq("person_id", invitation.created_by).eq("workspace_id", invitation.workspace_id)
      .is("followed_at", null).is("cancel_requested_at", null).is("undone_at", null).in("state", ["confirmed", "done", "failed"])
      .select("id, person_id, access_key_id, workspace_id, args, state");
    if (error) throw new Error("What waits could not be claimed.");
    const row = data?.[0];
    if (!row) return;
    const at = { id: row.id as string, workspaceId: row.workspace_id as string };
    const args = invitationArgs(await unseal(at, "args", row.args as string));
    if (!args || (!args.figures && !args.task)) return await done(at.id);
    const what = whatWaits(args);
    let sent = false;
    try {
      if (late) throw new Refused("It waited more than a day after they joined, so it was not sent. Propose it again.");
      if (row.state === "failed") throw new Refused("It is not certain that the invitation was made as you said yes to it.");
      const { data: key } = await db().from("access_keys").select(KEY_ROW).eq("id", row.access_key_id).maybeSingle();
      const actor = key && key.created_by === row.person_id && key.workspace_id === row.workspace_id ? await actorOfKey(key, { touch: false }) : null;
      if (!actor || "feed" in actor) throw new Forbidden("The connection that prepared it no longer works.");
      await assertMayActAfterYes(actor, "people:invite");
      const figures = args.figures ? { metrics: args.shares.filter((s) => s.type === "metric").map((s) => s.id), period: null, to: { person: joinerId } } : null;
      // Both are checked before either leaves.
      if (figures) await figuresHandler.check(actor, figures);
      let slug: string | null = null;
      if (args.task) {
        assertScope(actor, "actions:ask");
        slug = (await assertMayAsk(actor, { id: args.task.metric }, joinerId)).slug;
        await assertWithinAskLimits(creatorOf(actor), joinerId);
      }
      // From here a break-off is not tried again, as part of it may have left. A stop or an undo meanwhile wins, and of two runs only
      // the first to note it sends.
      const { data: go, error: e } = await db().from("assistant_proposals").update({ follow_sending_at: new Date().toISOString() }).eq("id", at.id).is("followed_done_at", null).is("follow_sending_at", null).select("id");
      if (e) throw new Error("It could not be noted that this is being sent.");
      if (!go?.length) return;
      await auditedAsActor(actor, async () => {
        if (figures) {
          await figuresHandler.run(actor, figures);
          sent = true;
        }
        if (args.task) await askWithKey(actor, { metric: slug!, period: args.task.period!, assignee: joinerId, kind: "task", text: args.task.text, due: args.task.due }, { type: "mcp" });
      });
    } catch (e) {
      const figuresSent = sent ? "The figures were sent. " : "";
      if (e instanceof AskedNotTold) {
        await sendCheckNotice(invitation.created_by, invitation.workspace_id, "Saved, but not sent: the Task your assistant prepared", [`${figuresSent}The Task for ${args.email} is saved in Ziffr, but they could not be told about it.`, "Tell them yourself, or ask again in Ziffr."], transport);
      } else {
        const why = e instanceof Refused || e instanceof Forbidden ? e.message : "It could not be done.";
        await sendNotSentNotice(invitation.created_by, invitation.workspace_id, what, sent ? `The figures were sent, the Task was not. ${why}` : why, transport);
      }
    }
    await done(at.id);
  } catch (e) {
    console.error(`Assistant Proposals: what waited for an invitation could not be sent (${e instanceof Error ? e.message : "error"}).`);
  }
}

/** The release job: what waited for an invitation that was accepted, where the acceptance was broken off before it was dealt with.
 * Not started yet: sent now, checked again. Broken off while sending: never sent twice, and its person is told to check. */
export async function sendWhatStillWaits(transport?: MailTransport): Promise<void> {
  const stale = new Date(Date.now() - FOLLOW_BROKEN_OFF).toISOString();
  const broken = () => db().from("assistant_proposals").update({ followed_at: null }).eq("kind", "invitation").lt("followed_at", stale).is("followed_done_at", null).is("follow_sending_at", null);
  const released = await broken();
  if (released.error) throw new Error("What waits could not be read.");
  const { data: cut, error: cutError } = await db().from("assistant_proposals").update({ followed_done_at: new Date().toISOString() })
    .eq("kind", "invitation").lt("follow_sending_at", stale).is("followed_done_at", null).select("id, person_id, workspace_id, args");
  if (cutError) throw new Error("What waits could not be read.");
  for (const row of cut ?? []) {
    // One notice that cannot be sent keeps no other back; the person's list says it too.
    try {
      const args = invitationArgs(await unseal({ id: row.id as string, workspaceId: row.workspace_id as string }, "args", row.args as string).catch(() => null));
      await sendCheckNotice(row.person_id as string, row.workspace_id as string, "Check in Ziffr: what your assistant prepared", [`Sending this was broken off, so it is not certain whether it left: ${args ? whatWaits(args) : "figures or a Task waiting until someone joined."}`, "It is not tried again. Check in Ziffr."], transport);
    } catch {
      console.error("Assistant Proposals: a broken-off sending could not be told by email.");
    }
  }
  // A few minutes' grace: the acceptance itself sends at once.
  const { data, error } = await db().rpc("assistant_follow_due", { p_before: new Date(Date.now() - 5 * 60_000).toISOString(), p_limit: 20 });
  if (error) throw new Error("What waits could not be read.");
  for (const i of (data ?? []) as { invitation_id: number; workspace_id: string; created_by: string; accepted_by: string; accepted_at: string }[]) {
    await sendWhatWaited({ id: i.invitation_id, workspace_id: i.workspace_id, created_by: i.created_by }, i.accepted_by, transport, Date.parse(i.accepted_at) < Date.now() - TOO_LATE);
  }
}
