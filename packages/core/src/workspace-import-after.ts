// What lives inside a Workspace besides its numbers, brought in from a Workspace Export of version 4 (spec 0111 ticket 4;
// GLOSSARY: Value Note, Lock, Alert, Contact, Import): Value Notes, Locks, the importing Owner's own Alerts and Contacts.
// Every write goes through the core's ordinary operations or the note store, as the importing Owner, and every one keeps
// the outside off: an Alert is made paused, a Contact is made without the Metrics they submit (so no Prompt can ask them),
// and nothing here sends, schedules or connects anything. Approvals, decided Approvals and
// Snapshots are in workspace-import-held.ts; Threads, Retentions and Stand-ins are not written, and the report names them
// and the person confirms it (see `LEFT_OUT`).
// Security: the file is untrusted. A label that names nothing of this file is dropped and counted, never guessed. A note is
// filed under the importing Owner, who is the person adding it, and quotes the original author as plain text after the
// words (a name from the file, cleaned and cut); it never claims the author's identity, since the person has no account yet.
// An Alert is only made for the importing Owner themself, never for another person's name. A Contact keeps a name and an
// address only: the file cannot carry a chat link or a phone number, and none is read here.
import { db } from "./db";
import type { Actor } from "./actor";
import { addEntry, cleanNote, saidOfAtWrite, NOTES_PER_PERIOD, NOTE_MAX } from "./value-note-store";
import { openRows } from "./sealed-columns";
import { lockPeriod } from "./workflows";
import { addContact } from "./team";
import { ALERT_DELIVERIES, createAlert, updateAlert, type AlertDelivery } from "./alerts";
import type { AlertCondition } from "./alert-rules";
import type { WorkspaceExportRecord } from "@ziffr/pack/workspace-export";

type Of<K extends string> = Extract<WorkspaceExportRecord, { kind: K }>;
/** What was written of each kind, and what was dropped: counts only. */
export type AfterTally = { notes: number; locks: number; alerts: number; contacts: number; notesLeftOut: number; locksLeftOut: number; alertsLeftOut: number; contactsLeftOut: number; approvals: number; decisions: number; snapshots: number; approvalsLeftOut: number; decisionsLeftOut: number; snapshotsLeftOut: number; valuesKeptOut: number; figuresLeftOut: number; unknownReferences: number };
/**
 *
 */
export /**
 *
 */
const emptyTally = (): AfterTally => ({ notes: 0, locks: 0, alerts: 0, contacts: 0, notesLeftOut: 0, locksLeftOut: 0, alertsLeftOut: 0, contactsLeftOut: 0, approvals: 0, decisions: 0, snapshots: 0, approvalsLeftOut: 0, decisionsLeftOut: 0, snapshotsLeftOut: 0, valuesKeptOut: 0, figuresLeftOut: 0, unknownReferences: 0 });

/** Who a record is about, as plain text: control characters out, cut short. */
const nameOf = (by: string | undefined): string => (by ?? "").replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "a former member";

/** An imported Alert could neither be paused nor taken back: a fault, never a refusal, so the whole import stops and is undone. */
export class AlertNotPausedError extends Error {
  constructor() {
    super("An imported Alert could not be paused or taken back. Nothing was kept.");
    this.name = "AlertNotPausedError";
  }
}

/** Errors that are a refusal in plain words (a rule or a limit), which leave one record out; anything else is a fault and stops the import. */
const isRefusal = (e: unknown): boolean => e instanceof Error && !(e instanceof AlertNotPausedError) && (Object.getPrototypeOf(e) === Error.prototype || ["Refused", "Forbidden", "AlertRefused", "LimitReached"].includes(e.name));

/** Writes one Value Note under its Metric's value of the period, as the importing Owner, quoting the author as a name. */
export async function writeNote(actor: Actor, r: Of<"note">, metricId: number | undefined, tally: AfterTally): Promise<void> {
  if (metricId === undefined) return void tally.unknownReferences++;
  const { data: obs } = await db().from("observations").select("id, value, value_sealed").eq("workspace_id", actor.workspaceId).eq("metric_id", metricId).eq("period_start", r.period).order("id", { ascending: false }).limit(1);
  const [latest] = await openRows("observations", actor.workspaceId, (obs ?? []) as Record<string, unknown>[], "complete");
  if (!latest) return void tally.notesLeftOut++;
  const said = Number(latest.value);
  // A period holds only so many entries: the latest words come first in, the earliest are left behind.
  const { count } = await db().from("value_notes").select("id", { count: "exact", head: true }).eq("workspace_id", actor.workspaceId).eq("metric_id", metricId).eq("period_start", r.period).neq("kind", "removed");
  const room = NOTES_PER_PERIOD - (count ?? 0);
  // Each version's words as written, then who wrote them as a quoted name: the note is filed under the Owner who imports.
  const versions = [...(r.history ?? []), { text: r.text, by: r.by, at: r.at }].flatMap((v) => {
    const clean = cleanNote(v.text, "cut");
    if ("problem" in clean) return [];
    // The words give way, never the name: they are shortened to leave room for it.
    const written = ` (written by ${nameOf(v.by)}, ${v.at.slice(0, 10)})`;
    return [`${[...clean.words].slice(0, NOTE_MAX - [...written].length).join("").trimEnd()}${written}`];
  });
  if (room <= 0 || !versions.length) return void tally.notesLeftOut++;
  const saidOf = await saidOfAtWrite(actor.workspaceId, metricId, r.period, said);
  let noteId: number | null = null;
  for (const words of versions.slice(-room)) {
    const id: number = await addEntry(actor.workspaceId, {
      metric_id: metricId, period_start: r.period, note_id: noteId, kind: noteId === null ? "written" : "corrected", observation_id: Number(latest.id), words,
      said_of: saidOf, author_id: actor.personId, source: "web_form", added_later: true, ...(r.replaced ? { replaced_at: new Date().toISOString() } : {}),
    });
    noteId ??= id;
  }
  tally.notes++;
}

/** Locks a period after its values are in. A period the app would not lock (not yet over, waiting for an approval) is left out and counted. */
export async function writeLock(actor: Actor, r: Of<"lock">, metricId: number | undefined, tally: AfterTally): Promise<void> {
  if (metricId === undefined) return void tally.unknownReferences++;
  try {
    await lockPeriod(actor, metricId, r.period, true);
    tally.locks++;
  } catch (e) {
    if (!isRefusal(e)) throw e;
    tally.locksLeftOut++;
  }
}

/** Makes the importing Owner's own Alert, paused: it fires only when the Owner switches it on. Another person's Alert is left out. */
export async function writeAlert(actor: Actor, r: Of<"alert">, metricId: number | undefined, isSelf: boolean, tally: AfterTally): Promise<void> {
  if (metricId === undefined) return void tally.unknownReferences++;
  if (!isSelf) return void tally.alertsLeftOut++;
  const level = r.level ?? "";
  const condition: AlertCondition = r.condition === "missing_after_due" ? { kind: "missing_after_due" } : r.condition === "at_or_above" || r.condition === "below" ? { kind: r.condition, value: level } : { kind: r.condition, share: level };
  const delivery = (ALERT_DELIVERIES as readonly string[]).includes(r.delivery) ? (r.delivery as AlertDelivery) : "usual";
  try {
    const id = await createAlert(actor, { metricId, condition, delivery, includeUnapproved: r.includeUnapproved });
    // Always paused: an Alert is an outside effect, off until the Owner opens the Workspace and switches it on.
    // `create_alert` has no paused input (a migration would be needed), so the Alert is taken back when pausing fails:
    // it is never left active. Nothing fires inside the import either, as the import runs before the Workspace is opened.
    try {
      await updateAlert(actor, id, { paused: true });
    } catch (pauseError) {
      const { error } = await db().from("alerts").delete().eq("id", id).eq("workspace_id", actor.workspaceId);
      if (error) throw new AlertNotPausedError();
      throw pauseError instanceof Error && isRefusal(pauseError) ? pauseError : new Error("An imported Alert could not be paused, so it was left out.");
    }
    tally.alerts++;
  } catch (e) {
    if (!isRefusal(e)) throw e;
    tally.alertsLeftOut++;
  }
}

/** Makes a Contact with a name and an address and nothing else: no chat link, no phone, and no Metric to submit, so nothing can ask them. */
export async function writeContact(actor: Actor, r: Of<"contact">, tally: AfterTally): Promise<void> {
  try {
    await addContact(actor, { name: r.name, ...(r.email ? { email: r.email } : {}) });
    tally.contacts++;
  } catch (e) {
    if (!isRefusal(e)) throw e;
    tally.contactsLeftOut++;
  }
}
