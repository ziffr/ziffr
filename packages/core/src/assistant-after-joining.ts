// The figures and the Task that wait for an invitation made by spoken yes (spec 0134, section 4; GLOSSARY: Assistant Proposal,
// Invitation, Figures Message). They leave when the invited address accepts, checked again as the inviter, their connection and the
// joiner are then. Security: all or nothing is checked before the first leaves, they leave at most once, and a stop, an undo or
// "This was not me" drops them (assistant-held.ts). The inviter is told when nothing is sent.
import { assertScope, Forbidden, Refused } from "./actor";
import { actorOfKey, KEY_ROW } from "./access-keys";
import { askWithKey, assertMayAsk } from "./api-actions";
import { auditedAsActor } from "./audit-log";
import { assertMayActAfterYes } from "./after-a-yes";
import { figuresHandler } from "./assistant-figures";
import { invitationArgs } from "./assistant-invitation";
import { sendNotSentNotice } from "./assistant-notices";
import { unseal } from "./assistant-proposals";
import { db } from "./db";
import type { MailTransport } from "./mail";

type Invited = { id: number; workspace_id: string; created_by: string };

/** Sends what waited for this invitation, now that `joinerId` has accepted it. Never throws: the joining stands either way. The caller
 * has checked that the joiner is the invited address. */
export async function sendWhatWaited(invitation: Invited, joinerId: string, transport?: MailTransport): Promise<void> {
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
    if (!args || (!args.figures && !args.task)) return;
    const what = `${args.figures ? "figures" : ""}${args.figures && args.task ? " and " : ""}${args.task ? "a Task" : ""} for ${args.email}, waiting until they joined.`;
    let sent = false;
    try {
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
      }
      await auditedAsActor(actor, async () => {
        if (figures) {
          await figuresHandler.run(actor, figures);
          sent = true;
        }
        if (args.task) await askWithKey(actor, { metric: slug!, period: args.task.period!, assignee: joinerId, kind: "task", text: args.task.text, due: args.task.due }, { type: "mcp" });
      });
    } catch (e) {
      const why = e instanceof Refused || e instanceof Forbidden ? e.message : "It could not be done.";
      await sendNotSentNotice(invitation.created_by, invitation.workspace_id, what, sent ? `The figures were sent, the Task was not. ${why}` : why, transport);
    }
  } catch (e) {
    console.error(`Assistant Proposals: what waited for an invitation could not be sent (${e instanceof Error ? e.message : "error"}).`);
  }
}
