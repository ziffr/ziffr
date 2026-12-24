// Whom and what a change to many Metrics in chat may name (GLOSSARY: Chat Proposal, Group, Workflow; spec 0138). The chat
// never gives a model a list of people (spec 0119): the person types a name and Ziffr finds it here. Visibility: only the
// people and Groups the asker sees anyway (never a Contact's details), the asker's own Workflows, and the Metrics (with their
// Tags) the asker sees and programs may read, so Ziffr itself can check the Metrics a model lists against the person's words.
import { getGroups, peopleFor, visibleToPrograms } from "./access";
import type { Actor } from "./actor";
import { db } from "./db";
import { tagSight } from "./tag-sight";
import { getMetrics } from "./workspace-data";

/** The names a chat change may resolve, each with the id the change takes. */
export type ChatChangeTargets = { people: { id: string; name: string; /** False for a Contact, who does not sign in. */ member?: boolean }[]; groups: { id: number; name: string }[]; workflows: { id: number; name: string }[]; metrics: { slug: string; name: string; tags: string[]; /** The asker's own open Total: whoever it is shared with learns its sums. */ openTotal?: boolean }[] };

/** The people, Groups, own Workflows and visible Metrics of the asker. */
export async function chatChangeTargets(actor: Actor): Promise<ChatChangeTargets> {
  const [all, people, groups, workflows, memberships] = await Promise.all([
    getMetrics(actor.workspaceId),
    peopleFor(actor),
    getGroups(actor.workspaceId),
    db().from("workflows").select("id, name").eq("workspace_id", actor.workspaceId).eq("owner_id", actor.personId),
    db().from("memberships").select("user_id").eq("workspace_id", actor.workspaceId),
  ]);
  if (memberships.error) throw new Error("The members could not be read.");
  const members = new Set((memberships.data ?? []).map((r) => r.user_id as string));
  const seen = await visibleToPrograms(actor.workspaceId, actor.personId, all);
  const { namesByMetric } = await tagSight(actor, { metrics: all, seen });
  return {
    metrics: all.filter((m) => seen.has(m.id)).map((m) => ({ slug: m.slug, name: m.name, tags: namesByMetric.get(m.id) ?? [], openTotal: m.owner_id === actor.personId && Boolean(m.total?.open) })),
    people: people.map((p) => ({ id: p.id, name: p.name, member: members.has(p.id) })),
    groups: (actor.role === "guest" ? [] : groups).map((g) => ({ id: g.id, name: g.name })),
    workflows: (workflows.data ?? []).map((w) => ({ id: w.id as number, name: w.name as string })),
  };
}
