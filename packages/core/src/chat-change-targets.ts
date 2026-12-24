// Whom and what a change to many Metrics in chat may name (GLOSSARY: Chat Proposal, Group, Workflow; spec 0138). The chat
// never gives a model a list of people (spec 0119): the person types a name and Ziffr finds it here. Visibility: only the
// people and Groups the asker sees anyway (never a Contact's details) and the asker's own Workflows.
import { getGroups, peopleFor } from "./access";
import type { Actor } from "./actor";
import { db } from "./db";

/** The names a chat change may resolve, each with the id the change takes. */
export type ChatChangeTargets = { people: { id: string; name: string }[]; groups: { id: number; name: string }[]; workflows: { id: number; name: string }[] };

/** The people, Groups and own Workflows of the asker. */
export async function chatChangeTargets(actor: Actor): Promise<ChatChangeTargets> {
  const [people, groups, workflows] = await Promise.all([
    peopleFor(actor),
    getGroups(actor.workspaceId),
    db().from("workflows").select("id, name").eq("workspace_id", actor.workspaceId).eq("owner_id", actor.personId),
  ]);
  return {
    people: people.map((p) => ({ id: p.id, name: p.name })),
    groups: (actor.role === "guest" ? [] : groups).map((g) => ({ id: g.id, name: g.name })),
    workflows: (workflows.data ?? []).map((w) => ({ id: w.id as number, name: w.name as string })),
  };
}
