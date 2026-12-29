// What a message adds as it leaves (GLOSSARY: Value Note, Approval, Filled-in Value, Delivery; spec 0064): to an
// Approval's task the period before and the target, the period's newest Value Note quoted, and a link to send the value
// back; to the message about a Filled-in Value the note sent with that value. Internal to the
// core: it checks no Actor of the caller, so only a sender that has read the queued Delivery itself calls it. The
// words are put in as the message leaves and never kept with the Delivery: the Outbox, whose other readers may not see
// the value, never holds them, and words deleted for good meanwhile never go out. They are read with the core as the
// recipient, now, so it decides whether they see the value and which names they read (AGENTS.md rule 3).
import { db } from "../db";
import { seriesFor, visibleMetricIds } from "../access";
import { slackEscape } from "../connectors/slack";
import { targetFor } from "../compare";
import { yearStartFor } from "../fiscal-year";
import { formatValue } from "../format";
import { withQuotedNote } from "../note-quote";
import { periodLabel } from "../periods";
import { restsOnTotal } from "../totals";
import { getMetrics, mustRead } from "../workspace-data";
import { NOT_FINAL_STATES } from "../value-state";
import { numberStyleOf } from "../workspace-settings";
import type { Actor } from "../actor";
import type { ConnectorId } from "../connectors/index";
import type { Period } from "../types";

/** The target in words for a message: "at least 1,500", "at most 20" or "between 10 and 20"; null without one. */
function targetWords(min: number | null, max: number | null, fmt: (v: number) => string): string | null {
  if (min !== null && max !== null) return `between ${fmt(min)} and ${fmt(max)}`;
  if (min !== null) return `at least ${fmt(min)}`;
  if (max !== null) return `at most ${fmt(max)}`;
  return null;
}

/** The line that puts an Approval's value in its place: the period before and the target, as the recipient reads the
 * Metric now. Null unless the recipient sees the Metric; a Total, a calculated Metric or one whose inputs are withheld
 * gets none, as a Heads-up message gets none (a number there may count what the recipient is not shown). Numbers and
 * period names only, never a name or a note. */
async function approvalFacts(actor: Actor, metricId: number | null, period: string, via: ConnectorId): Promise<string | null> {
  if (metricId === null) return null;
  const ws = actor.workspaceId;
  const metrics = await getMetrics(ws);
  const m = metrics.find((x) => x.id === metricId);
  if (!m || m.archived_at || m.formula || m.inputs_withheld || restsOnTotal(m)) return null;
  const visible = await visibleMetricIds(ws, actor.personId, metrics);
  if (!visible.has(m.id)) return null;
  const [shown, style, ys] = await Promise.all([seriesFor(ws, metrics, visible, [m.id]), numberStyleOf(ws), yearStartFor(ws, m.period as Period)]);
  const fmt = (v: number) => formatValue(m, v, style);
  // Only a published value is "the period before": one still waiting for Approval is not yet a number to compare with.
  const waiting = new Set(((await mustRead<{ period_start: string }>(db().from("period_states").select("period_start").eq("workspace_id", ws).eq("metric_id", m.id).lt("period_start", period).in("state", [...NOT_FINAL_STATES]), "Approvals could not be read. Try again in a moment.")).data ?? []).map((r) => r.period_start));
  const before = (shown.series[m.slug] ?? []).filter((p) => p.period < period && !waiting.has(p.period)).at(-1);
  const t = targetFor(m, period, shown.targets[m.id]);
  const goal = targetWords(t.min === null ? null : Number(t.min), t.max === null ? null : Number(t.max), fmt);
  const parts = [before ? `Period before (${periodLabel(before.period, m.period as Period, ys)}): ${fmt(before.value)}.` : null, goal ? `Target: ${goal}.` : null].filter(Boolean);
  if (!parts.length) return null;
  const line = parts.join(" ");
  return via === "slack" ? slackEscape(line) : line;
}

/** Lines put above the last one of a message, which stays the link Ziffr appended. */
function above(body: string, lines: string[], via: ConnectorId): string {
  if (!lines.length) return body;
  const end = body.trimEnd();
  const at = end.lastIndexOf("\n");
  return [end.slice(0, Math.max(at, 0)).trimEnd(), ...lines, end.slice(at + 1)].filter(Boolean).join(via === "email" ? "\n\n" : "\n");
}

/** The message about a Filled-in Value, with the note sent with that value quoted, as its recipient may read it now. A
 * Contact signs in nowhere and reads no notes, so theirs comes back as it was. */
async function withFilledInNote(body: string, d: { id?: number; workspace_id: string; recipient_id: string }, via: ConnectorId): Promise<string> {
  const ws = d.workspace_id;
  const { data: sent } = await db().from("deliveries").select("filled_in_observation_id").eq("id", d.id ?? 0).eq("workspace_id", ws).maybeSingle();
  if (!sent?.filled_in_observation_id) return body;
  const [{ data: obs }, { data: member }] = await Promise.all([
    db().from("observations").select("metric_id, period_start, entered_by").eq("id", sent.filled_in_observation_id).eq("workspace_id", ws).maybeSingle(),
    db().from("memberships").select("role").eq("workspace_id", ws).eq("user_id", d.recipient_id).maybeSingle(),
  ]);
  if (!obs || !member) return body;
  if (!obs.entered_by) return body;
  // The note sent with the value: the first one its enterer wrote on it before any Approval or Lock. A newer note on
  // the same value is not what this message is about.
  const { data: own } = await db().from("value_notes").select("id").eq("workspace_id", ws).eq("observation_id", sent.filled_in_observation_id)
    .eq("author_id", obs.entered_by).eq("added_later", false).is("note_id", null).is("proposal", null).order("id").limit(1).maybeSingle();
  if (!own) return body;
  const { periodValueNotes } = await import("../value-notes");
  const notes = await periodValueNotes({ personId: d.recipient_id, workspaceId: ws, role: member.role }, obs.metric_id as number, String(obs.period_start));
  const note = notes?.current.find((n) => n.id === own.id);
  return note ? withQuotedNote(body, via, { author: note.author, correctedBy: note.correctedBy, words: note.words, more: 0 }) : body;
}

/** A Delivery's words, with what an Approval's message adds where it is the task of an open Approval going to its
 * Approver: the period before and the target (only if they see the Metric), the period's newest Value Note quoted, and,
 * given `site` (where this Ziffr is), a "send it back" link to the task with that panel open (not on WhatsApp, whose
 * message already ends "Approve or send back in Ziffr"). The message about a Filled-in Value gets that value's note.
 * Any other message comes back as it was. */
export async function withApprovalNote(body: string, d: { id?: number; workspace_id: string; recipient_id: string; kind: string; action_id?: number | null }, via: ConnectorId, site?: string): Promise<string> {
  const filled = d.kind === "filled_in";
  if (!filled && (d.kind !== "task" || !d.action_id)) return body;
  try {
    if (filled) return await withFilledInNote(body, d, via);
    const { data: a } = await db().from("actions").select("metric_id, period_start, purpose, status, assignee_id").eq("id", d.action_id).eq("workspace_id", d.workspace_id).maybeSingle();
    if (a?.purpose !== "approval" || a.status !== "open" || a.assignee_id !== d.recipient_id) return body;
    const { data: member } = await db().from("memberships").select("role").eq("workspace_id", d.workspace_id).eq("user_id", d.recipient_id).maybeSingle();
    if (!member) return body;
    const actor: Actor = { personId: d.recipient_id, workspaceId: d.workspace_id, role: member.role };
    // Loaded here, not at the top: the note core reads through modules that themselves send messages.
    const { periodValueNotes } = await import("../value-notes");
    const notes = await periodValueNotes(actor, a.metric_id as number, String(a.period_start));
    const [newest, ...others] = notes?.current ?? [];
    const facts = await approvalFacts(actor, a.metric_id as number | null, String(a.period_start), via);
    const withFacts = above(body, facts ? [facts] : [], via);
    const quoted = newest ? withQuotedNote(withFacts, via, { author: newest.author, correctedBy: newest.correctedBy, words: newest.words, more: others.length }) : withFacts;
    // The link names the task by its id alone and opens a page that asks for sign-in; nothing is done by opening it.
    const root = via === "whatsapp" ? undefined : site?.replace(/\/+$/, "");
    return root ? above(quoted, [`Send it back instead: ${root}/actions/${Number(d.action_id)}?do=send-back`], via) : quoted;
  } catch (e) {
    // The message goes either way: the note is on the value's page. The error's own words never hold the note's.
    console.error("A Value Note could not be quoted in a message:", e instanceof Error ? e.message : "unknown");
    return body;
  }
}
