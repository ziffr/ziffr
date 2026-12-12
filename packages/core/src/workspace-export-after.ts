// What lives inside a Workspace besides its numbers, in a Workspace Export of version 4 (GLOSSARY: Workspace Export, Value Note, Lock,
// Approval, Thread, Snapshot, Alert, Retention, Contact, Stand-in; spec 0111 ticket 3, "Move a customer"): standing Value Notes, Locks,
// open Approvals and decided ones, Threads with their replies, Snapshots, the exporting Owner's own Alerts, confirmed Retentions,
// Contacts and Stand-ins. Guests and their Shares need no record here: they travel as `person` records of role guest and `share` records.
// Security: only what the exporting Owner may see, each kind by the rule of its own screen. Notes and Threads of a Metric of the file only
// (so one the Owner sees); Approvals and Threads through `readableActions`, the Thread reader rule; Snapshots through `listSnapshots` and
// `openSnapshot`, which keep what the reader may see; Alerts are the Owner's own (`listMyAlerts`), never another person's, and no Webhook
// travels. A Contact travels with a name and an email address, never a chat link or a phone number. A Stand-in is read without its Token's
// code. Nothing here is a key, a token, a sealed value as stored, a password hash or a session. Names of people are names, never ids.
import { db } from "./db";
import { allRows } from "./workspace-data";
import { openNames, openRows } from "./sealed-columns";
import { readableActions } from "./access";
import { noteEntries, noteThreads, isPast, wordsShown } from "./value-note-store";
import { listSnapshots, openSnapshot } from "./snapshots";
import { listMyAlerts } from "./alerts";
import { storedRetention } from "./retention-words";
import type { Actor } from "./actor";
import { WORKSPACE_EXPORT_LIMITS as L, type WorkspaceExportRecord } from "@ziffr/pack/workspace-export";

type Row = Record<string, unknown>;
type After = Extract<WorkspaceExportRecord, { kind: "note" | "lock" | "approval" | "decision" | "thread" | "snapshot" | "alert" | "retention" | "contact" | "standin" }>;
const UNSAFE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;
const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Text on one line, no control or direction characters, at most `max` characters; null when empty or longer. */
const line = (s: unknown, max: number): string | null => {
  const text = String(s ?? "").replace(UNSAFE, " ").replace(/\s+/g, " ").trim();
  return text && [...text].length <= max ? text : null;
};
const instant = (v: unknown): string | null => {
  const t = new Date(String(v));
  return Number.isNaN(t.getTime()) ? null : t.toISOString().replace(/\.\d{3}Z$/, "Z");
};
const day = (v: unknown): string | null => (typeof v === "string" && DAY.test(v.slice(0, 10)) ? v.slice(0, 10) : null);
const FAILED = "What lives in the Workspace could not be read for the file. Try again in a moment.";
const ok = <T>(r: { data: T[] | null; error?: unknown }): T[] => {
  if (r.error) throw new Error(FAILED);
  return r.data ?? [];
};

/** What the reader needs of the plan. `metricLabel` and `personLabel` are the labels of the file; `dashboardLabel` its dashboards. */
export type AfterInput = {
  actor: Actor;
  metricLabel: Map<number, string>;
  personLabel: Map<string, string>;
  dashboardLabel: Map<number, string>;
  skip: (what: string, name: string, why: string) => void;
};

/** The records of version 4 for this Owner, in the order of the format; empty for none. */
export async function afterRecords(i: AfterInput): Promise<After[]> {
  const { actor, metricLabel, personLabel, dashboardLabel, skip } = i;
  const ws = actor.workspaceId;
  const ids = [...metricLabel.keys()];
  const out: After[] = [];
  if (!ids.length) return out;
  const known = new Map<string, string | null>();
  const names = async (people: string[]) => {
    const need = [...new Set(people)].filter((p) => !known.has(p));
    for (let n = 0; n < need.length; n += 200) {
      const rows = ok(await db().from("profiles").select("id, name").in("id", need.slice(n, n + 200)));
      const opened = await openNames(ws, rows);
      for (const r of opened) known.set(String(r.id), line(r.name, L.name));
      for (const p of need.slice(n, n + 200)) if (!known.has(p)) known.set(p, null);
    }
  };
  const nameOf = (p: unknown) => (p ? known.get(String(p)) ?? null : null);

  // Value Notes: the words as they stand now, never the history. A removed, deleted or replaced note stays behind.
  const notes = async () => {
    let cutNotes = 0;
    for (const [id, label] of metricLabel) {
      const threads = noteThreads(await noteEntries(ws, id)).filter((t) => !isPast(t)).reverse();
      await names(threads.map((t) => t.latest.author_id));
      for (const t of threads) {
        const words = line(wordsShown(t.latest, t), L.noteText);
        const period = day(t.first.period_start);
        const at = instant(t.latest.created_at);
        if (!words || !period || !at) { cutNotes++; continue; }
        const by = nameOf(t.latest.author_id);
        out.push({ kind: "note", metric: label, period, text: words, ...(by ? { by } : {}), at });
      }
    }
    if (cutNotes) skip("Value Notes", `${cutNotes} note${cutNotes === 1 ? "" : "s"}`, "Left out: empty or longer than the file holds. The older versions of a note stay behind.");
  };

  // Locks: a locked period takes no more values.
  const locks = async () => {
    const locks = await allRows<Row>((from, to) => db().from("period_states").select("metric_id, period_start").eq("workspace_id", ws).eq("state", "locked").in("metric_id", ids).order("metric_id").order("period_start").range(from, to));
    for (const r of locks) {
      const metric = metricLabel.get(Number(r.metric_id));
      const period = day(r.period_start);
      if (metric && period) out.push({ kind: "lock", metric, period });
    }
  };

  // Approvals, decisions and Threads: the Actions this Owner may read, by the same Thread reader rule as the Actions screen.
  const actionsAndThreads = async () => {
    const actions = (await readableActions(ws, actor.personId)).filter((a) => a.metric_id !== null && metricLabel.has(a.metric_id)) as unknown as Row[];
    const messages = new Map<number, Row[]>();
    const threadIds = actions.filter((a) => a.purpose !== "approval").map((a) => Number(a.id));
    for (let n = 0; n < threadIds.length; n += 200) {
      const chunk = threadIds.slice(n, n + 200);
      const rows = await allRows<Row>((from, to) => db().from("thread_messages").select("id, action_id, author_id, body, correction_value, created_at").eq("workspace_id", ws).in("action_id", chunk).order("id").range(from, to));
      for (const r of await openRows("thread_messages", ws, rows)) messages.set(Number(r.action_id), [...(messages.get(Number(r.action_id)) ?? []), r as Row]);
    }
    await names([...actions.flatMap((a) => [a.asker_id, a.assignee_id]), ...[...messages.values()].flat().map((m) => m.author_id)].filter(Boolean).map(String));
    const labelOfPerson = (p: unknown) => personLabel.get(String(p));
    let corrections = 0;
    let longThreads = 0;
    let unreadable = 0;
    for (const a of actions) {
      const metric = metricLabel.get(Number(a.metric_id))!;
      const period = day(a.period_start);
      const at = instant(a.created_at);
      if (!period || !at) { unreadable++; continue; }
      const text = line(a.question, L.threadText) ?? (a.purpose === "approval" ? "Approval requested" : null);
      if (a.purpose === "approval") {
        const hold = a.held_recording_id !== null && a.held_recording_id !== undefined;
        if (a.status === "open") {
          const assignee = labelOfPerson(a.assignee_id);
          const asker = labelOfPerson(a.asker_id);
          out.push({ kind: "approval", metric, period, ...(assignee ? { assignee } : {}), ...(asker ? { asker } : {}), text: text ?? "Approval requested", at, ...(hold ? { heldForRange: true } : {}) });
        } else {
          const by = nameOf(a.assignee_id);
          out.push({ kind: "decision", metric, period, ...(by ? { by } : {}), at: instant(a.updated_at) ?? at, ...(hold ? { hold: true } : {}) });
        }
        continue;
      }
      if (a.purpose === "checklist" || !text) { unreadable++; continue; }
      const all = messages.get(Number(a.id)) ?? [];
      if (all.length > L.threadMessages) longThreads++;
      const replies = all.slice(0, L.threadMessages).flatMap((m) => {
        if (m.correction_value !== null && m.correction_value !== undefined) corrections++;
        const body = line(m.body, L.threadText);
        const when = instant(m.created_at);
        const by = nameOf(m.author_id);
        return body && when ? [{ ...(by ? { by } : {}), text: body, at: when }] : [];
      });
      const by = nameOf(a.asker_id);
      const assignee = nameOf(a.assignee_id);
      out.push({ kind: "thread", metric, period, text, ...(by ? { by } : {}), ...(assignee ? { assignee } : {}), status: a.status as "open" | "answered" | "closed", at, ...(replies.length ? { messages: replies } : {}) });
    }
    if (corrections) skip("Threads", `${corrections} proposed Correction${corrections === 1 ? "" : "s"}`, "Stay behind: a reply's proposed value is not carried, only its words.");
    if (longThreads) skip("Threads", `${longThreads} long Thread${longThreads === 1 ? "" : "s"}`, `Only the first ${L.threadMessages} replies of each are in the file.`);
    if (unreadable) skip("Actions", `${unreadable} Action${unreadable === 1 ? "" : "s"}`, "Left out: no words that fit the file, or no period.");
  };

  // Snapshots: what the Owner may open of each dashboard of the file, with the numbers of the Metrics of the file only.
  const snapshots = async () => {
    let lostSnapshots = 0;
    let cutFigures = 0;
    for (const [dashboardId, label] of dashboardLabel) {
      let list;
      try { list = await listSnapshots(actor, dashboardId); } catch { continue; }
      for (const s of list) {
        try {
          const open = await openSnapshot(actor, s.id);
          const figures: { metric: string; period: string; value: number }[] = [];
          for (const [key, points] of Object.entries(open.data.series)) {
            const metric = /^\d{1,12}$/.test(key) ? metricLabel.get(Number(key)) : undefined;
            if (!metric) continue;
            for (const p of points) {
              const period = day(p.period);
              if (!period || typeof p.value !== "number" || !Number.isFinite(p.value) || Math.abs(p.value) > L.magnitude) continue;
              if (figures.length >= L.snapshotFigures) { cutFigures++; break; }
              figures.push({ metric, period, value: Number(p.value.toFixed(L.decimals)) });
            }
          }
          const start = day(s.start);
          const end = day(s.end);
          const takenAt = instant(s.takenAt);
          const words = line(s.label, L.name);
          if (!start || !end || !takenAt || !words || end < start) { lostSnapshots++; continue; }
          const name = line(open.name, L.name);
          const intro = line(open.intro, L.threadText);
          out.push({ kind: "snapshot", dashboard: label, label: words, start, end, takenAt, shown: s.shownAt !== null, ...(name ? { name } : {}), ...(intro ? { intro } : {}), figures });
        } catch {
          lostSnapshots++;
        }
      }
    }
    if (lostSnapshots) skip("Snapshots", `${lostSnapshots} Snapshot${lostSnapshots === 1 ? "" : "s"}`, "Left out: could not be opened, or its words or period do not fit the file.");
    if (cutFigures) skip("Snapshots", "long Snapshots", `Only the first ${L.snapshotFigures} numbers of a Snapshot are in the file.`);
  };

  // The Owner's own Alerts, never anybody else's; the Webhooks they also use stay behind.
  const alerts = async () => {
    const mine = personLabel.get(actor.personId);
    const alerts = mine ? await listMyAlerts(actor) : [];
    let webhooks = 0;
    for (const a of alerts) {
      const metric = metricLabel.get(a.metric.id);
      if (!metric || !mine) continue;
      if (a.webhookIds.length) webhooks++;
      const c = a.condition;
      const level = c.kind === "share_of_target" || c.kind === "changed_more" ? c.share : c.kind === "at_or_above" || c.kind === "below" ? c.value : undefined;
      out.push({ kind: "alert", metric, person: mine, condition: c.kind, ...(level !== undefined ? { level: String(level) } : {}), delivery: String(a.delivery), includeUnapproved: a.includeUnapproved, paused: a.paused !== null || a.pausedByPerson });
    }
    if (webhooks) skip("Alerts", `${webhooks} Alert${webhooks === 1 ? "" : "s"} with a Personal Webhook`, "Stay behind: no Webhook travels.");
  };

  // Retentions: confirmed ones only; one waiting for its first day stays behind.
  const retentions = async () => {
    const rows = await allRows<Row>((from, to) => db().from("metrics").select("id, retention").eq("workspace_id", ws).in("id", ids).not("retention", "is", null).order("id").range(from, to));
    const wsRow = ok(await db().from("workspaces").select("default_retention").eq("id", ws));
    const def = storedRetention(wsRow[0]?.default_retention);
    for (const r of [...(def ? [{ id: null as number | null, retention: def }] : []), ...rows.flatMap((r) => { const s = storedRetention(r.retention); return s ? [{ id: Number(r.id) as number | null, retention: s }] : []; })]) {
      const metric = r.id === null ? undefined : metricLabel.get(r.id);
      if (r.id !== null && !metric) continue;
      out.push({ kind: "retention", ...(metric ? { metric } : {}), keepMonths: r.retention.keep_months, then: r.retention.then, ...(r.retention.then === "condense" ? { into: r.retention.into } : {}) });
    }
  };

  // Contacts and Stand-ins come from the Tokens of the Metrics of the file, read without their code.
  const people = async () => {
    const tokens = await allRows<Row>((from, to) => db().from("tokens").select("metric_id, submitter_id, stand_in_id, stands_in_for").eq("workspace_id", ws).in("metric_id", ids).order("id").range(from, to));
    const contactMetrics = new Map<string, Set<string>>();
    for (const t of tokens) {
      if (t.stands_in_for) continue;
      const metric = metricLabel.get(Number(t.metric_id));
      const who = String(t.submitter_id);
      if (metric && !personLabel.has(who)) contactMetrics.set(who, (contactMetrics.get(who) ?? new Set()).add(metric));
    }
    if (contactMetrics.size) {
      const people = [...contactMetrics.keys()];
      const found: Row[] = [];
      for (let n = 0; n < people.length; n += 200) found.push(...((await openRows("contacts", ws, ok(await db().from("contacts").select("person_id, email").eq("workspace_id", ws).in("person_id", people.slice(n, n + 200))) as Row[])) as Row[]));
      await names(found.map((f) => String(f.person_id)));
      let n = 0;
      let nameless = 0;
      for (const f of found.sort((a, b) => String(a.person_id).localeCompare(String(b.person_id)))) {
        const name = nameOf(f.person_id);
        if (!name) { nameless++; continue; }
        const email = typeof f.email === "string" && f.email.length <= L.email && EMAIL.test(f.email) ? f.email : undefined;
        out.push({ kind: "contact", id: `c${++n}`, name, ...(email ? { email } : {}), submits: [...contactMetrics.get(String(f.person_id))!].slice(0, L.workflowMetrics) });
      }
      if (nameless) skip("Contacts", `${nameless} Contact${nameless === 1 ? "" : "s"}`, "Left out: no name that fits the file.");
      skip("Contacts", "chat links and phone numbers", "Stay behind: a Contact travels with a name and an email address only.");
    }
    const seen = new Set<string>();
    let lostStandIns = 0;
    for (const t of tokens) {
      if (!t.stand_in_id || t.stands_in_for) continue;
      const metric = metricLabel.get(Number(t.metric_id));
      const submitter = personLabel.get(String(t.submitter_id));
      const standIn = personLabel.get(String(t.stand_in_id));
      if (!metric) continue;
      if (!submitter || !standIn || submitter === standIn) { lostStandIns++; continue; }
      const key = `${metric}|${submitter}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ kind: "standin", metric, submitter, standIn });
    }
    if (lostStandIns) skip("Stand-ins", `${lostStandIns} Stand-in${lostStandIns === 1 ? "" : "s"}`, "Left out: the submitter or the Stand-in is not a person of the file.");
  };

  await notes();
  await locks();
  await actionsAndThreads();
  await snapshots();
  await alerts();
  await retentions();
  await people();
  return out;
}
