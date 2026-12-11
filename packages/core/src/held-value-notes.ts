// The words around a decision on a held value (GLOSSARY: Value Note, Allowed range; spec 0107, ticket #2620). The reason an
// approver gives with a decision, a question about a held value and the sender's answer are kept as Value Notes on that
// value, so they show where Value Notes show (History tab, widget history panel) with or without a Workflow. Nothing here
// changes who may read a note: a note is read by whoever sees the value (value-notes.ts decides, per reader). The value stays
// held while a question waits, and nobody decides differently because of it.
import { db } from "./db";
import { Forbidden, Refused, type Actor } from "./actor";
import { refuseInDemo } from "./demo";
import { deliverNotice } from "./deliveries";
import { openOne, openRows } from "./sealed-columns";
import { addEntry, cleanNote, noteEntries, NOTES_FULL, NOTES_PER_PERIOD } from "./value-note-store";
import type { ChangeSource } from "./webhook-events";
import type { SourceId } from "./types";

/** The way a Value Note says where it came from, for the channel a decision came through. */
export function noteSourceOf(source: ChangeSource): SourceId {
  switch (source.type) {
    case "email": return "mail";
    case "slack": case "teams": case "telegram": case "whatsapp": case "api": return source.type;
    case "mcp": return "api";
    default: return "web_form";
  }
}

type Latest = { id: number; value: number };

/** The period's latest value, number opened; null when there is none or it is no number. */
async function latestOf(ws: string, metricId: number, period: string): Promise<Latest | null> {
  const { data, error } = await db().from("observations").select("id, value, value_sealed").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1);
  if (error) throw new Error("The value could not be read.");
  const [row] = (await openRows("observations", ws, (data ?? []) as Record<string, unknown>[])) as { id: number; value: number | null }[];
  return row && typeof row.value === "number" ? { id: Number(row.id), value: row.value } : null;
}

/** Keeps `words` as a note on the period's latest value, unless the same words stand there already or the period holds as many
 * notes as it keeps. Returns false when nothing was added. Throws on a read or write failure. */
async function keep(ws: string, at: { metricId: number; period: string }, by: string, words: string, source: SourceId, addedLater: boolean): Promise<boolean> {
  const latest = await latestOf(ws, at.metricId, at.period);
  if (!latest) return false;
  const entries = await noteEntries(ws, at.metricId, at.period);
  if (entries.some((e) => e.observation_id === latest.id && e.author_id === by && e.words === words && e.kind !== "removed" && e.replaced_at === null)) return false;
  if (entries.filter((e) => e.kind !== "removed").length >= NOTES_PER_PERIOD) return false;
  await addEntry(ws, { metric_id: at.metricId, period_start: at.period, note_id: null, kind: "written", observation_id: latest.id, words, said_of: latest.value, author_id: by, source, added_later: addedLater });
  return true;
}

/** The reason given with a decision on a held value, kept as a Value Note (one line, at most NOTE_MAX characters). The caller
 * has checked that this person may decide. Never fails the decision: a note that cannot be kept is left out and logged without its words. */
export async function noteOnDecision(ws: string, at: { metricId: number; period: string }, by: string, reason: string, source: ChangeSource): Promise<void> {
  const cleaned = cleanNote(reason.split("\n")[0] ?? "", "cut");
  if ("problem" in cleaned) return;
  try {
    await keep(ws, at, by, cleaned.words, noteSourceOf(source), false);
  } catch (e) {
    console.error("The reason for a decision could not be kept as a Value Note:", e instanceof Error ? e.message : "unknown");
  }
}

/** The period's hold, when it is the range's and still waits: who sent the value, and the open task of its approval. */
async function waiting(ws: string, metricId: number, period: string): Promise<{ sender: string | null; assignee: string | null; name: string } | null> {
  const [{ data: st }, { data: task }, { data: m }] = await Promise.all([
    db().from("period_states").select("state, held_for_range, approval_for").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).maybeSingle(),
    db().from("actions").select("assignee_id").eq("workspace_id", ws).eq("metric_id", metricId).eq("period_start", period).eq("status", "open").not("held_recording_id", "is", null).maybeSingle(),
    db().from("metrics").select("id, name").eq("workspace_id", ws).eq("id", metricId).maybeSingle(),
  ]);
  if (!st || st.state !== "approval" || st.held_for_range !== true || !m) return null;
  const metric = (await openOne("metrics", ws, m)) as { name: string } | null;
  return { sender: (st.approval_for as string | null) ?? null, assignee: (task?.assignee_id as string | null) ?? null, name: metric?.name ?? "the Metric" };
}

const NOT_HELD = "This value is not waiting for approval.";

function wordsOf(input: unknown): string {
  const cleaned = cleanNote(input, "refuse");
  if ("problem" in cleaned) throw new Refused(cleaned.problem);
  return cleaned.words;
}

/** The approver of a held value asks its sender a question; it is kept as a Value Note on the value and the sender is told that
 * there is one (never its words: they may not see the Metric). The value stays held. Only the person the open task is asked of. */
export async function askAboutHeldValue(actor: Actor, metricId: number, period: string, words: unknown): Promise<{ saved: true }> {
  refuseInDemo(actor);
  const ws = actor.workspaceId;
  const held = await waiting(ws, Number(metricId), String(period));
  if (!held || held.assignee !== actor.personId) throw new Forbidden(NOT_HELD);
  const text = wordsOf(words);
  try {
    if (!(await keep(ws, { metricId: Number(metricId), period: String(period) }, actor.personId, text, "web_form", false))) throw new Refused(NOTES_FULL);
  } catch (e) {
    if (e instanceof Refused) throw e;
    throw new Refused("The question could not be saved. Try again.");
  }
  if (held.sender && held.sender !== actor.personId) {
    await deliverNotice(ws, { recipientId: held.sender, senderId: actor.personId, subject: `A question about your value for ${held.name}`, text: `Your value for ${held.name} waits for approval, and the approver has a question about it. Answer on the Metric's History tab. The value stays as it is until it is decided.`, link: null, quiet: true }).catch((e) => console.error("The sender could not be told of a question:", e instanceof Error ? e.message : e));
  }
  return { saved: true };
}

/** The sender of a held value answers beside it, as a Value Note of their own. Only the one the value is from, and only while it waits. */
export async function answerAboutHeldValue(actor: Actor, metricId: number, period: string, words: unknown): Promise<{ saved: true }> {
  refuseInDemo(actor);
  const ws = actor.workspaceId;
  const held = await waiting(ws, Number(metricId), String(period));
  if (!held || !held.sender || held.sender !== actor.personId) throw new Forbidden(NOT_HELD);
  const text = wordsOf(words);
  try {
    if (!(await keep(ws, { metricId: Number(metricId), period: String(period) }, actor.personId, text, "web_form", false))) throw new Refused(NOTES_FULL);
  } catch (e) {
    if (e instanceof Refused) throw e;
    throw new Refused("The answer could not be saved. Try again.");
  }
  return { saved: true };
}
