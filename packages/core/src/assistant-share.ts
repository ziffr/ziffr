// Share and View Link by spoken yes (spec 0134, section 5, ticket #3600; GLOSSARY: Share Proposal, Assistant Proposal): the assistant
// reads a Share Proposal back and, on the person's yes, confirms it. A Share to someone in the Workspace is given at once; a View Link
// to an address waits 5 minutes. Security: only the key's own open proposal, every Share rule again at the yes and when a held one
// leaves, only access this confirm gave is taken back, and the answer never holds the link.
import { assertMayActAfterYes } from "./after-a-yes";
import { creatorOf, type Actor, type KeyActor } from "./actor";
import { db } from "./db";
import { openOne, UNREADABLE_METRIC } from "./sealed-columns";
import { isSealed } from "./workspace-keys";
import { getGroups } from "./access";
import { dashboardMetricIds, share, shareRoleOf, shareWithGroup } from "./sharing";
import { listRows } from "./breakdown-parts";
import { revokeViewLink } from "./view-links";
import { assertMayPropose, assertNoShareYet, confirmShareProposal, declineShareProposal, getShareProposal, openProposalOfKey, previewFingerprint, previewShareProposal, thingsOf } from "./share-proposals";
import type { ViewPayload } from "./view-links";
import { quoted } from "./assistant-invitation";
import { refuse, type AssistantProposalHandler } from "./assistant-proposals";
import type { ShareRole, WidgetSettings } from "./types";

/** What a Share or View Link proposal stores: the Share Proposal it confirms. */
export type ShareConfirmArgs = { proposal: number };

/** What was made: only ids and states, never the address of a View Link. */
export type ShareConfirmResult = { kind: "share" | "view_link"; emailState: "sent" | "failed" | null; viewLinkId: number | null };

/** The days a View Link may run when a spoken yes confirms it. */
export const SPOKEN_LINK_MAX_DAYS = 30;

type StoredProposal = NonNullable<Awaited<ReturnType<typeof openProposalOfKey>>>;
type Thing = { type: "dashboard" | "metric"; id: number; name: string; metrics: number | null };

const list = (parts: string[]) => (parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);
const named = (t: Thing) => (t.type === "metric" ? `the Metric ${quoted(t.name)}` : `the dashboard ${quoted(t.name)} (${t.metrics} ${t.metrics === 1 ? "Metric" : "Metrics"})`);

/** Why a View Link proposal can only be confirmed in Ziffr, or null when a yes is enough: kept numbers, no message, at most 30 days, a plain address. */
export function needsZiffr(row: { kind: "view_link" | "share"; frozen: boolean; message: string | null; ends_on: string | null; recipient_email: string | null; snapshot_id: number | null }, now = Date.now()): string | null {
  if (row.kind !== "view_link") return null;
  if (row.snapshot_id !== null) return "A View Link to a Snapshot is confirmed in Ziffr, where you see which period it shows.";
  if (!row.frozen) return "A View Link with live numbers is confirmed in Ziffr.";
  if (row.message) return "A View Link with a message is confirmed in Ziffr.";
  if (!row.ends_on || Date.parse(`${row.ends_on}T00:00:00Z`) - now > SPOKEN_LINK_MAX_DAYS * 86_400_000) return `A View Link that works longer than ${SPOKEN_LINK_MAX_DAYS} days is confirmed in Ziffr.`;
  if (!/^[\x21-\x7e]+$/.test(row.recipient_email ?? "")) return "That address has letters that cannot be checked by ear. Confirm it in Ziffr.";
  return null;
}

/** The name of each thing as it is read back: never ciphertext or a placeholder. */
async function thingNames(actor: Actor, row: StoredProposal): Promise<{ things: Thing[]; within: number[][] }> {
  const things: Thing[] = [];
  const within: number[][] = [];
  for (const t of thingsOf(row)) {
    const table = t.type === "metric" ? "metrics" : "dashboards";
    const { data: found } = await db().from(table).select("id, name").eq("id", t.id).eq("workspace_id", actor.workspaceId).maybeSingle();
    const opened = found ? await openOne(table, actor.workspaceId, found).catch(() => null) : null;
    const name = opened?.name as string | null | undefined;
    if (!name || isSealed(name) || name === UNREADABLE_METRIC) throw refuse("failed", "The name of one of these could not be read, so it cannot be read back to you. Confirm it in Ziffr.");
    const ids = t.type === "dashboard" ? [...new Set(await dashboardMetricIds(actor.workspaceId, t.id))].sort((a, b) => a - b) : null;
    if (ids) within.push(ids);
    things.push({ ...t, name, metrics: ids?.length ?? null });
  }
  return { things, within };
}

/** The key's own open proposal of the wanted kind, or a refusal: decided, ran out, or never this key's. */
async function proposalOf(actor: KeyActor, args: ShareConfirmArgs, kind: "share" | "view_link"): Promise<StoredProposal> {
  const id = (args as { proposal?: unknown } | null)?.proposal;
  const row = typeof id === "number" ? await openProposalOfKey(creatorOf(actor), Number(actor.key.id), id) : null;
  if (!row || row.kind !== kind) throw refuse("changed", "That proposal no longer waits. Ask for it again.");
  return row;
}

/** A Share's recipient as it is read back and held to: a person with their address, or a Group with its members. */
async function recipientOf(actor: Actor, row: StoredProposal) {
  if (row.recipient_person_id) {
    const { data } = await db().from("profiles").select("email").eq("id", row.recipient_person_id).maybeSingle();
    const label = (await getShareProposal(actor, row.id))?.recipient.label ?? "A person";
    const address = String(data?.email ?? "");
    return { type: "person" as const, id: row.recipient_person_id, label, address, members: [row.recipient_person_id], words: `${quoted(label)}${address ? ` (${address})` : ""}` };
  }
  const group = (await getGroups(actor.workspaceId)).find((g) => g.id === row.recipient_group_id);
  if (!group) throw refuse("changed", "That Group is gone.");
  const members = [...group.members].sort();
  return { type: "group" as const, id: String(group.id), label: group.name, address: null, members, words: `the Group ${quoted(group.name)} (${members.length} ${members.length === 1 ? "person" : "people"})` };
}

/** The person's Actor when only their id is known (the undo of a confirm), or null once they left the Workspace. */
async function personActor(by: { personId: string; workspaceId: string | null }): Promise<Actor | null> {
  if (!by.workspaceId) return null;
  const { data, error } = await db().from("memberships").select("role").eq("workspace_id", by.workspaceId).eq("user_id", by.personId).maybeSingle();
  if (error) throw new Error("The membership could not be read.");
  return data ? { personId: by.personId, workspaceId: by.workspaceId, role: data.role as Actor["role"], viaKey: true } : null;
}

async function proposalRow(by: { personId: string; workspaceId: string | null }, id: number) {
  const { data } = await db().from("share_proposals").select("dashboard_id, metric_ids, role, recipient_person_id, recipient_group_id").eq("id", id).eq("proposer_id", by.personId).eq("workspace_id", by.workspaceId ?? "").maybeSingle();
  return data as { dashboard_id: number | null; metric_ids: number[] | null; role: ShareRole; recipient_person_id: string | null; recipient_group_id: number | null } | null;
}

/** A Share Proposal that gives a Share, confirmed by a yes: given at once. */
export const shareHandler: AssistantProposalHandler<ShareConfirmArgs, ShareConfirmResult> = {
  kind: "share",
  /** Every rule of the Share again, and the words to read back. */
  async check(actor, args) {
    await assertMayActAfterYes(actor, "shares:confirm");
    const person = creatorOf(actor);
    const row = await proposalOf(actor, args, "share");
    const to = { person: row.recipient_person_id, group: row.recipient_group_id };
    await assertMayPropose(person, thingsOf(row), to, row.role);
    await assertNoShareYet(person.workspaceId, thingsOf(row), to);
    const { things, within } = await thingNames(person, row);
    const recipient = await recipientOf(person, row);
    const as = row.role === "editor" ? "as Editor: they can look and change" : "as Viewer: they can look, not change";
    const readBack = `Share ${list(things.map(named))} with ${recipient.words} ${as}. They can see it at once. You can undo the Share, but what they saw stays seen.`;
    const { type, id, label, address, members } = recipient;
    return { readBack, facts: { recipient: { type, id, label, address }, things, role: row.role }, unsaid: [within, members] };
  },
  /** Gives the Shares. */
  async run(actor, args, note) {
    const result: ShareConfirmResult = { kind: "share", emailState: null, viewLinkId: null };
    // Noted after the re-checks and before the first Share, so that a run that dies halfway can still be undone.
    await confirmShareProposal(creatorOf(actor), args.proposal, null, undefined, async () => { await note?.(result); });
    return result;
  },
  /** One Share of the day's limit for each thing shared, counted from the facts just checked. */
  uses: (_args, facts) => ({ shares: (facts as { things: Thing[] }).things.length }),
  /** The words of the email to the person. */
  notice(_args, facts) {
    const f = facts as { recipient: { label: string }; things: Thing[]; role: ShareRole };
    return { what: `a Share of ${list(f.things.map(named))} with ${quoted(f.recipient.label)} as ${f.role === "editor" ? "Editor" : "Viewer"}.` };
  },
  drop: dropProposal,
  /** Takes back the Shares this confirm gave, unless their role was changed since. */
  async undo(by, args) {
    const person = await personActor(by);
    const row = await proposalRow(by, args.proposal);
    if (!person || !row) return { words: "The Share can no longer be taken back from here. Look in Ziffr.", stays: "the person or Group it went to" };
    let left = 0;
    const to = { person: row.recipient_person_id, group: row.recipient_group_id };
    for (const t of thingsOf(row)) {
      const role = await shareRoleOf(person.workspaceId, t.type, t.id, to);
      if (!role) continue;
      if (role !== row.role) { left += 1; continue; }
      const take = to.person ? share(person, t.type, t.id, to.person, null) : shareWithGroup(person, t.type, t.id, Number(to.group), null);
      await take.catch(() => console.error("Assistant Proposals: a Share could not be taken back."));
      // Only what is read as gone counts as taken back.
      if (await shareRoleOf(person.workspaceId, t.type, t.id, to)) left += 1;
    }
    return left ? { words: "Some access was changed since, or is no longer yours to take back. It stays. Look in Ziffr.", stays: (await getShareProposal(person, args.proposal))?.recipient.label ?? "the person or Group it went to" } : { words: "The access is taken back. What they saw stays seen." };
  },
};

/** The widget settings known to hold no words of anyone's: choices, counts, dates and keys. Any other filled setting (a Finding, a
 * note, a free layout, a View Design with its literal strings, or one added later) counts as written text, so that it fails closed. */
const WORDLESS = new Set<string>(["window", "display", "scaleAs", "showTarget", "showForecast", "numberLook", "showNotes", "rows", "slope", "period", "compare",
  "compareTarget", "fullPeriods", "noteHighlight", "asOf", "tagSource", "ratingSource", "thenNowScale", "heatmapPeriod", "metricSource",
  "changeWindow", "changeSince", "varianceBack", "varianceColumns", "sectionLine", "sectionMetrics", "sectionFolded"] satisfies (keyof WidgetSettings)[]);

/** What of a View Link's preview the person did not hear: whether it holds written text (then only Ziffr confirms, where it is
 * seen first), and a print of everything but the numbers, so that a change while the email waits stops it. */
export function unspoken(view: ViewPayload | null): { words: boolean; print: string } {
  if (!view) return { words: false, print: "" };
  const { data } = view;
  const filled = (v: unknown) => Array.isArray(v) ? v.length > 0 : Boolean(v);
  const words = Boolean(view.intro?.trim())
    || (view.widgets ?? []).some((w) => Boolean(w.title?.trim()) || Object.entries(w.settings ?? {}).some(([k, v]) => !WORDLESS.has(k) && filled(v)))
    || Object.values(data.goals ?? {}).some((g) => Boolean(g.note)) || Object.keys(data.offered ?? {}).length > 0;
  // Every row's label, parts included, with the label of the row it is a part of.
  const labels = Object.fromEntries(Object.entries(data.breakdowns ?? {}).map(([id, periods]) => [id, [...new Set(Object.values(periods).flatMap((rows) => listRows(rows).map((r) => JSON.stringify([r.parent ?? null, r.label]))))].sort()]));
  const print = previewFingerprint({ ...view, data: { ...data, series: {}, targets: {}, projections: {}, condensed: {}, openActions: {}, pending: {}, locked: {}, soFar: {}, today: undefined, goals: {}, breakdowns: labels as never } });
  return { words, print };
}

/** A View Link Proposal confirmed by a yes: it waits 5 minutes, then the link is made and emailed. */
export const viewLinkHandler: AssistantProposalHandler<ShareConfirmArgs, ShareConfirmResult> = {
  kind: "view_link",
  holdMinutes: 5,
  /** Every rule of the View Link again, and the words to read back. */
  async check(actor, args) {
    await assertMayActAfterYes(actor, "shares:confirm");
    await assertMayActAfterYes(actor, "addresses:new");
    const person = creatorOf(actor);
    const row = await proposalOf(actor, args, "view_link");
    const why = needsZiffr(row);
    if (why) throw refuse("invalid", why);
    const content = unspoken(await previewShareProposal(person, args.proposal));
    if (content.words) throw refuse("invalid", "What this View Link would show holds written text that was not read out, such as an introduction, a widget title, a Finding or a note. Confirm it in Ziffr, where you see it first.");
    const { things, within } = await thingNames(person, row);
    const email = row.recipient_email!;
    const readBack = `Send ${email} a View Link to ${list(things.map(named))}, with the numbers kept as they are when it leaves, working until ${row.ends_on}. The email leaves 5 minutes after your yes; until then you can stop it. Once sent, the email cannot be taken back; the link can be revoked.`;
    return { readBack, facts: { email, things, ends: row.ends_on, frozen: row.frozen }, unsaid: [within, content.print] };
  },
  /** Makes the View Link and emails it. */
  async run(actor, args, note) {
    const person = creatorOf(actor);
    const seen = previewFingerprint(await previewShareProposal(person, args.proposal));
    // Noted as soon as the link exists, so that it can be revoked even if something after it fails.
    const made = await confirmShareProposal(person, args.proposal, seen, undefined, async (viewLinkId) => { await note?.({ kind: "view_link", emailState: null, viewLinkId }); });
    return { kind: "view_link", emailState: made.emailState, viewLinkId: made.viewLinkId ?? null };
  },
  /** One new address of the day's limit. */
  uses: () => ({ new_addresses: 1 }),
  /** The words of the email to the person. */
  notice(_args, facts) {
    const f = facts as { email: string; things: Thing[] };
    return { what: `a View Link to ${list(f.things.map(named))} for ${f.email}. It leaves after 5 minutes.` };
  },
  drop: dropProposal,
  /** Revokes the link; an email already sent stays. */
  async undo(by, args, result) {
    const person = await personActor(by);
    let id = result?.viewLinkId ?? null;
    if (!id) {
      const { data, error } = await db().from("share_proposals").select("view_link_id, status").eq("id", args.proposal).eq("proposer_id", by.personId).eq("workspace_id", by.workspaceId ?? "").maybeSingle();
      // Only a proposal that is read and was never confirmed is known to have no link.
      if (error || !data || (data.status === "confirmed" && !data.view_link_id)) return { words: "The View Link could not be found, so it was not revoked. Look in Ziffr, under the dashboard's View Links.", stays: "whoever has the View Link" };
      id = data.view_link_id as number | null;
    }
    if (!id) return { words: "No link was made." };
    if (!person) return { words: "The link can no longer be revoked from here. Look in Ziffr.", stays: "whoever has the View Link" };
    await revokeViewLink(person, id);
    const { data: now, error } = await db().from("view_links").select("revoked_at").eq("id", id).eq("workspace_id", person.workspaceId).maybeSingle();
    // Gone with its dashboard is as closed as revoked.
    if (error || (now && !now.revoked_at)) throw new Error("The View Link could not be revoked. Try again, or revoke it in Ziffr.");
    return { words: "The link is revoked and no longer opens. The email already sent stays with them." };
  },
};

/** A stopped proposal takes the waiting Share Proposal with it, so that nobody confirms it later by mistake. */
async function dropProposal(by: { personId: string; workspaceId: string | null }, args: ShareConfirmArgs): Promise<void> {
  const person = await personActor(by);
  if (!person) {
    // Someone who has left no longer acts in the Workspace: their own waiting proposal is declined directly.
    if (!by.workspaceId) return;
    const { error } = await db().from("share_proposals").update({ status: "declined", decided_at: new Date().toISOString() }).eq("id", args.proposal).eq("proposer_id", by.personId).eq("workspace_id", by.workspaceId).eq("status", "open");
    if (error) throw new Error("The waiting Share Proposal could not be declined.");
    return;
  }
  try {
    await declineShareProposal({ ...person, viaKey: undefined }, args.proposal);
  } catch (e) {
    // Only a proposal read as decided, run out or gone has nothing left waiting.
    const { data, error } = await db().from("share_proposals").select("status, expires_at").eq("id", args.proposal).eq("proposer_id", by.personId).eq("workspace_id", person.workspaceId).maybeSingle();
    if (error || (data?.status === "open" && Date.parse(data.expires_at as string) > Date.now())) throw e;
  }
}
