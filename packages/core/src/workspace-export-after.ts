// What lives inside a Workspace besides its numbers, in a Workspace Export of version 4 (GLOSSARY: Workspace Export, Value Note, Lock,
// Approval, Thread, Snapshot, Alert, Retention, Contact, Stand-in; spec 0111 ticket 3, "Move a customer"): standing Value Notes, Locks,
// open Approvals and decided ones, Threads with their replies, Snapshots, the exporting Owner's own Alerts, confirmed Retentions,
// Contacts and Stand-ins. Guests and their Shares need no record here: they travel as `person` records of role guest and `share` records.
// The records are made one Metric or one page at a time and handed on as they are made (an async generator), never all at once, so a
// Workspace at the limits of the format (a million notes, a hundred thousand Threads of two hundred replies) is never held in memory.
// A Thread stops taking replies before its line nears the longest a line may be, and says how many it left out.
// Security: only what the exporting Owner may see, each kind by the rule of its own screen. Notes and Threads of a Metric of the file only
// (so one the Owner sees); Approvals and Threads through `readableActions`, the Thread reader rule; Snapshots through `listSnapshots` and
// `openSnapshot`, which keep what the reader may see; Alerts are the Owner's own (`listMyAlerts`), never another person's, and no Webhook
// travels. A Contact travels with a name and an email address, never a chat link or a phone number. A Stand-in is read without its Token's
// code. Nothing here is a key, a token, a sealed value as stored, a password hash or a session. Names of people are names, never ids.
import { readImportedDecision } from "./imported-decision";
import { db } from "./db";
import { allRows } from "./workspace-data";
import { openNames, openRows } from "./sealed-columns";
import { readableActions } from "./access";
import { wordsShown } from "./value-note-store";
import { noteThreadsForFile } from "./value-notes";
import { keptRests, listSnapshots, openSnapshot } from "./snapshots";
import { restsOnTotal } from "./totals";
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
/** The longest a record's line may be, with a margin, measured in UTF-8 bytes as the file's checker does. */
export const AFTER_LINE_BUDGET = L.lineBytes - 32 * 1024;
const bytes = (v: unknown) => Buffer.byteLength(JSON.stringify(v), "utf8");
/** How many rows one read takes: the pages of the generator. */
const PAGE = 500;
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
  /** The label of each Metric of the file by its slug, which is how a Snapshot keys its series (never a Metric id). */
  slugLabel: Map<string, string>;
  skip: (what: string, name: string, why: string) => void;
};

/** Rows of one query in pages, so none is held longer than its page; a read that failed throws, it does not pass for empty. */
async function* pagesOf<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error?: unknown }>): AsyncGenerator<T[]> {
  for (let from = 0; ; from += PAGE) {
    const rows = ok(await page(from, from + PAGE - 1));
    if (rows.length) yield rows;
    if (rows.length < PAGE) return;
  }
}

/** Whether any note of these Metrics has earlier words to carry (a corrected or replaced one that was not removed or deleted):
 * the header must say version 9 before the notes are read. Ids and kinds only, no words. */
export async function hasNoteHistory(ws: string, metricIds: number[]): Promise<boolean> {
  if (!metricIds.length) return false;
  const past = new Set<number>(), gone = new Set<number>();
  for await (const rows of pagesOf<Row>((from, to) => db().from("value_notes").select("id, note_id, kind, replaced_at, erased_at").eq("workspace_id", ws).in("metric_id", metricIds).is("proposal", null).order("id").range(from, to))) {
    for (const r of rows) {
      const thread = Number(r.note_id ?? r.id);
      if (r.kind === "removed" || r.erased_at !== null) gone.add(thread);
      else if (r.kind === "corrected" || r.replaced_at !== null) past.add(thread);
    }
  }
  return [...past].some((t) => !gone.has(t));
}

/** The records of version 4 for this Owner, in the order of the format, one at a time as they are read; none for none. */
export async function* afterRecords(i: AfterInput): AsyncGenerator<After> {
  const { actor, metricLabel, personLabel, dashboardLabel, slugLabel, skip } = i;
  const ws = actor.workspaceId;
  const ids = [...metricLabel.keys()];
  if (!ids.length) return;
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
  // A person is named only when they are in the file or are a Contact of it; one who has left is no name, as the screen says "A former member".
  const nameOf = (p: unknown) => (p && personLabel.has(String(p)) ? known.get(String(p)) ?? null : null);

  // Value Notes: the words as they stand now and their earlier words. A removed or deleted note stays behind, whole.
  async function* notes(): AsyncGenerator<After> {
    let cutNotes = 0;
    for (const [id, label] of metricLabel) {
      // The same sight rule as the screen: a value the Owner sees, still there, and a calculated Metric whose inputs are not withheld.
      const threads = (await noteThreadsForFile(actor, id)).reverse();
      await names(threads.flatMap((t) => t.entries.map((e) => e.author_id)));
      for (const t of threads) {
        const words = line(wordsShown(t.latest, t), L.noteText);
        const period = day(t.first.period_start);
        const at = instant(t.latest.created_at);
        if (!words || !period || !at) { cutNotes++; continue; }
        const by = nameOf(t.latest.author_id);
        const history = t.entries.filter((e) => e.id !== t.latest.id && e.kind !== "removed").flatMap((e) => {
          const text = line(wordsShown(e, t), L.noteText);
          const when = instant(e.created_at);
          const who = nameOf(e.author_id);
          return text && when ? [{ text, ...(who ? { by: who } : {}), at: when }] : [];
        }).slice(-49);
        yield { kind: "note", metric: label, period, text: words, ...(by ? { by } : {}), at, ...(t.replaced ? { replaced: true } : {}), ...(history.length ? { history } : {}) };
      }
    }
    if (cutNotes) skip("Value Notes", `${cutNotes} note${cutNotes === 1 ? "" : "s"}`, "Left out: empty or longer than the file holds.");
  }

  // Locks: a locked period takes no more values.
  async function* locks(): AsyncGenerator<After> {
    for await (const rows of pagesOf<Row>((from, to) => db().from("period_states").select("metric_id, period_start").eq("workspace_id", ws).eq("state", "locked").in("metric_id", ids).order("metric_id").order("period_start").range(from, to))) {
      for (const r of rows) {
        const metric = metricLabel.get(Number(r.metric_id));
        const period = day(r.period_start);
        if (metric && period) yield { kind: "lock", metric, period };
      }
    }
  }

  // Every period held out of the numbers: waiting for an Approval (with or without a task) or left out (sent back, or outside its range).
  // One not yet judged (`unapproved`) travels as waiting. More than the file holds refuses the export: a hold cut off would count.
  async function holds(): Promise<Map<string, { metric: string; period: string; leftOut: boolean; text: string | null; at: string }>> {
    const out = new Map<string, { metric: string; period: string; leftOut: boolean; text: string | null; at: string }>();
    for await (const rows of pagesOf<Row>((from, to) => db().from("period_states").select("*").eq("workspace_id", ws).in("metric_id", ids).or("state.eq.approval,rejected.eq.true").order("metric_id").order("period_start").range(from, to))) {
      for (const r of (await openRows("period_states", ws, rows)) as Row[]) {
        const metric = metricLabel.get(Number(r.metric_id));
        const period = day(r.period_start);
        if (!metric || !period) continue;
        const leftOut = r.rejected === true && r.unapproved !== true;
        out.set(`${Number(r.metric_id)}:${period}`, { metric, period, leftOut, text: leftOut ? line(r.note, L.threadText) : null, at: instant(r.updated_at) ?? new Date().toISOString() });
      }
      if (out.size > L.perKind.approval) throw new Error("This Workspace holds more values for Approval than a Workspace Export carries.");
    }
    return out;
  }

  /** Whether a closed Approval task approved or sent back; undefined where nothing says (superseded, or closed by the system). */
  async function outcomeOf(a: Row): Promise<"approved" | "sent_back" | undefined> {
    if (a.status === "answered") return "sent_back";
    const rows = ok(await db().from("thread_messages").select("id, action_id, author_id, body").eq("workspace_id", ws).eq("action_id", Number(a.id)).eq("author_id", String(a.assignee_id)).order("id", { ascending: false }).limit(20)) as Row[];
    for (const m of (await openRows("thread_messages", ws, rows)) as Row[]) {
      const body = String(m.body ?? "");
      if (body === "Approved." || body.startsWith("Approved: ")) return "approved";
      if (body.startsWith("Sent back: ") || body.startsWith("Rejected: ")) return "sent_back";
    }
    return undefined;
  }

  // Approvals, decisions and Threads: the Actions this Owner may read, by the same Thread reader rule as the Actions screen.
  async function* actionsAndThreads(): AsyncGenerator<After> {
    const actions = (await readableActions(ws, actor.personId)).filter((a) => a.metric_id !== null && metricLabel.has(a.metric_id)) as unknown as Row[];
    const labelOfPerson = (p: unknown) => personLabel.get(String(p));
    const held = await holds();
    let corrections = 0;
    let longThreads = 0;
    let cutReplies = 0;
    let unreadable = 0;
    // A few Actions at a time, so the replies of a few are held, never of all (a Thread may hold two hundred long ones).
    for (let n = 0; n < actions.length; n += 10) {
      const chunk = actions.slice(n, n + 10);
      const messages = new Map<number, Row[]>();
      const beyond = new Map<number, number>();
      const threadIds = chunk.filter((a) => a.purpose !== "approval").map((a) => Number(a.id));
      if (threadIds.length) {
        // Per Thread only its oldest cap+1 replies are read and opened (the extra one tells the Thread is longer), however many a Member
        // posted: memory stays bounded. How many more there are is counted by a query that returns no rows.
        await Promise.all(threadIds.map(async (id) => {
          const rows = ok(await db().from("thread_messages").select("id, action_id, author_id, body, correction_value, created_at").eq("workspace_id", ws).eq("action_id", id).order("id").limit(L.threadMessages + 1)) as Row[];
          messages.set(id, (await openRows("thread_messages", ws, rows)) as Row[]);
          if (rows.length > L.threadMessages) {
            const { count, error } = await db().from("thread_messages").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("action_id", id);
            if (error) throw error;
            beyond.set(id, Math.max(0, (count ?? rows.length) - rows.length));
          }
        }));
      }
      await names([...chunk.flatMap((a) => [a.asker_id, a.assignee_id]), ...[...messages.values()].flat().map((m) => m.author_id)].filter(Boolean).map(String));
      for (const a of chunk) {
        const metric = metricLabel.get(Number(a.metric_id))!;
        const period = day(a.period_start);
        const at = instant(a.created_at);
        if (!period || !at) { unreadable++; continue; }
        const text = line(a.question, L.threadText) ?? (a.purpose === "approval" ? "Approval requested" : null);
        if (a.purpose === "approval") {
          const hold = a.held_recording_id !== null && a.held_recording_id !== undefined;
          if (a.status === "open") {
            const key = `${Number(a.metric_id)}:${period}`;
            const leftOut = held.get(key)?.leftOut;
            held.delete(key);
            const assignee = labelOfPerson(a.assignee_id);
            const asker = labelOfPerson(a.asker_id);
            yield { kind: "approval", metric, period, ...(assignee ? { assignee } : {}), ...(asker ? { asker } : {}), text: text ?? "Approval requested", at, ...(hold ? { heldForRange: true } : {}), ...(leftOut ? { leftOut: true } : {}) };
          } else {
            // A decision an Import brought in is held by the importing Owner; its words name who decided it.
            const imported = readImportedDecision(String(a.question));
            const by = imported ? imported.by : nameOf(a.assignee_id);
            const outcome = imported ? imported.outcome : await outcomeOf(a);
            yield { kind: "decision", metric, period, ...(by ? { by } : {}), at: instant(a.updated_at) ?? at, ...(hold ? { hold: true } : {}), ...(outcome ? { outcome } : {}) };
          }
          continue;
        }
        if (a.purpose === "checklist" || !text) { unreadable++; continue; }
        const all = messages.get(Number(a.id)) ?? [];
        const by = nameOf(a.asker_id);
        const assignee = nameOf(a.assignee_id);
        const head = { kind: "thread" as const, metric, period, text, ...(by ? { by } : {}), ...(assignee ? { assignee } : {}), status: a.status as "open" | "answered" | "closed", at };
        // Replies are taken, oldest first, while the line stays under its budget in UTF-8 bytes: one Thread of long replies in other
        // scripts must not make the checker refuse the whole file, so what does not fit is counted and left out, never cut half way.
        let size = bytes(head) + 20;
        const replies: { by?: string; text: string; at: string }[] = [];
        let left = beyond.get(Number(a.id)) ?? 0;
        for (const m of all) {
          if (m.correction_value !== null && m.correction_value !== undefined) corrections++;
          const body = line(m.body, L.threadText);
          const when = instant(m.created_at);
          const who = nameOf(m.author_id);
          if (!body || !when) continue;
          const reply = { ...(who ? { by: who } : {}), text: body, at: when };
          const add = bytes(reply) + 1;
          if (replies.length >= L.threadMessages || size + add > AFTER_LINE_BUDGET) { left++; continue; }
          size += add;
          replies.push(reply);
        }
        if (left) { longThreads++; cutReplies += left; }
        yield { ...head, ...(replies.length ? { messages: replies } : {}), ...(left ? { repliesLeftOut: left } : {}) };
      }
    }
    // Held periods with no open task the Owner reads: they are held all the same.
    for (const h of held.values()) yield { kind: "approval", metric: h.metric, period: h.period, text: h.text ?? (h.leftOut ? "Left out" : "Approval requested"), at: h.at, ...(h.leftOut ? { leftOut: true } : {}) };
    if (corrections) skip("Threads", `${corrections} proposed Correction${corrections === 1 ? "" : "s"}`, "Stay behind: a reply's proposed value is not carried, only its words.");
    if (longThreads) skip("Threads", `${cutReplies} repl${cutReplies === 1 ? "y" : "ies"} of ${longThreads} long Thread${longThreads === 1 ? "" : "s"}`, `Left out: a Thread holds at most ${L.threadMessages} replies and a line of the file is limited in size. Each such Thread says how many it left out.`);
    if (unreadable) skip("Actions", `${unreadable} Action${unreadable === 1 ? "" : "s"}`, "Left out: no words that fit the file, or no period.");
  }

  // Snapshots: what the Owner may open of each dashboard of the file, with the numbers of the Metrics of the file only.
  async function* snapshots(): AsyncGenerator<After> {
    let lostSnapshots = 0;
    let cutFigures = 0;
    let unlisted = 0;
    for (const [dashboardId, label] of dashboardLabel) {
      let list;
      try { list = await listSnapshots(actor, dashboardId); } catch { continue; }
      for (const s of list) {
        let made: After | null = null;
        try {
          const open = await openSnapshot(actor, s.id, { noGoals: true, forExport: true });
          const figures: { metric: string; period: string; value: number; rests?: number[] }[] = [];
          // What the Totals rested on when it was taken (server only until here). Fails closed: a figure that rested on a Total is
          // written only with the whole list, every Total and every Metric counted being in the file; else it is left out.
          const kept = await keptRests(ws, s.id);
          const fromTotals = new Set([...open.data.metrics.filter(restsOnTotal).map((m) => m.id), ...Object.keys(kept ?? {}).map(Number)]);
          const rests: { total: string; parts: string[] }[] = [];
          const position = new Map<string, number>();
          /** The positions in `rests` of what one figure rested on; null when that cannot be said in full. */
          const restOf = (id: number, period: string): number[] | null => {
            const on = kept?.[id]?.[period];
            if (!on?.length || on.length > L.restsPerFigure) return null;
            const entries = on.map((r) => {
              const total = metricLabel.get(r.total);
              const parts = r.parts.map((n) => metricLabel.get(n));
              return total && parts.length && parts.every((x) => x) ? { total, parts: parts as string[] } : null;
            });
            if (!entries.every((e) => e !== null)) return null;
            const out = entries.map((entry) => {
              const key = JSON.stringify(entry);
              if (!position.has(key)) position.set(key, rests.push(entry!) - 1);
              return position.get(key)!;
            });
            return rests.length > L.snapshotFigures ? null : [...new Set(out)];
          };
          const idOf = new Map(open.data.metrics.map((m) => [m.slug, m.id]));
          for (const [key, points] of Object.entries(open.data.series)) {
            // The series are keyed by the slug of a Metric, never its id: a slug of digits is a slug.
            const metric = slugLabel.get(key);
            if (!metric) continue;
            for (const p of points) {
              const period = day(p.period);
              if (!period || typeof p.value !== "number" || !Number.isFinite(p.value) || Math.abs(p.value) > L.magnitude) continue;
              if (figures.length >= L.snapshotFigures) { cutFigures++; break; }
              const id = idOf.get(key);
              // A series of a Metric the Snapshot does not describe: what it rested on is unknown, so it stays behind.
              const needs = id === undefined || fromTotals.has(id);
              const on = needs && id !== undefined ? restOf(id, p.period) : null;
              if (needs && !on) { unlisted++; continue; }
              figures.push({ metric, period, value: Number(p.value.toFixed(L.decimals)), ...(on ? { rests: on } : {}) });
            }
          }
          const start = day(s.start);
          const end = day(s.end);
          const takenAt = instant(s.takenAt);
          const words = line(s.label, L.name);
          if (!start || !end || !takenAt || !words || end < start) { lostSnapshots++; continue; }
          const name = line(open.name, L.name);
          const intro = line(open.intro, L.threadText);
          made = { kind: "snapshot", dashboard: label, label: words, start, end, takenAt, shown: s.shownAt !== null, ...(name ? { name } : {}), ...(intro ? { intro } : {}), ...(rests.length ? { rests: rests.slice(0, L.snapshotFigures) } : {}), figures };
        } catch {
          lostSnapshots++;
        }
        if (made) yield made;
      }
    }
    if (lostSnapshots) skip("Snapshots", `${lostSnapshots} Snapshot${lostSnapshots === 1 ? "" : "s"}`, "Left out: could not be opened, or its words or period do not fit the file.");
    if (unlisted) skip("Snapshots", `${unlisted} number${unlisted === 1 ? "" : "s"} of Snapshots`, "Left out: what it added up cannot be listed in full in the file.");
    if (cutFigures) skip("Snapshots", "long Snapshots", `Only the first ${L.snapshotFigures} numbers of a Snapshot are in the file.`);
  };

  // The Owner's own Alerts, never anybody else's; the Webhooks they also use stay behind.
  async function* alerts(): AsyncGenerator<After> {
    const mine = personLabel.get(actor.personId);
    const alerts = mine ? await listMyAlerts(actor) : [];
    let webhooks = 0;
    for (const a of alerts) {
      const metric = metricLabel.get(a.metric.id);
      if (!metric || !mine) continue;
      if (a.webhookIds.length) webhooks++;
      const c = a.condition;
      const level = c.kind === "share_of_target" || c.kind === "changed_more" ? c.share : c.kind === "at_or_above" || c.kind === "below" ? c.value : undefined;
      yield ({ kind: "alert", metric, person: mine, condition: c.kind, ...(level !== undefined ? { level: String(level) } : {}), delivery: String(a.delivery), includeUnapproved: a.includeUnapproved, paused: a.paused !== null || a.pausedByPerson } as After);
    }
    if (webhooks) skip("Alerts", `${webhooks} Alert${webhooks === 1 ? "" : "s"} with a Personal Webhook`, "Stay behind: no Webhook travels.");
  }

  // Retentions: confirmed ones only; one waiting for its first day stays behind.
  async function* retentions(): AsyncGenerator<After> {
    const rows = await allRows<Row>((from, to) => db().from("metrics").select("id, retention").eq("workspace_id", ws).in("id", ids).not("retention", "is", null).order("id").range(from, to));
    const wsRow = ok(await db().from("workspaces").select("default_retention").eq("id", ws));
    const def = storedRetention(wsRow[0]?.default_retention);
    for (const r of [...(def ? [{ id: null as number | null, retention: def }] : []), ...rows.flatMap((r) => { const s = storedRetention(r.retention); return s ? [{ id: Number(r.id) as number | null, retention: s }] : []; })]) {
      const metric = r.id === null ? undefined : metricLabel.get(r.id);
      if (r.id !== null && !metric) continue;
      yield ({ kind: "retention", ...(metric ? { metric } : {}), keepMonths: r.retention.keep_months, then: r.retention.then, ...(r.retention.then === "condense" ? { into: r.retention.into } : {}) } as After);
    }
  }

  // Contacts and Stand-ins come from the Tokens of the Metrics of the file, read without their code.
  async function* people(): AsyncGenerator<After> {
    // Tokens are read twice in pages (Contacts first, then Stand-ins, as the format orders them), never all at once.
    const tokenPages = () => pagesOf<Row>((from, to) => db().from("tokens").select("metric_id, submitter_id, stand_in_id, stands_in_for").eq("workspace_id", ws).in("metric_id", ids).order("id").range(from, to));
    const contactMetrics = new Map<string, Set<string>>();
    for await (const tokens of tokenPages()) for (const t of tokens) {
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
        // A Contact is named by what the Workspace holds of them, since only a Contact of a Metric of the file is read here.
        const name = known.get(String(f.person_id)) ?? null;
        if (!name) { nameless++; continue; }
        const email = typeof f.email === "string" && f.email.length <= L.email && EMAIL.test(f.email) ? f.email : undefined;
        yield ({ kind: "contact", id: `c${++n}`, name, ...(email ? { email } : {}), submits: [...contactMetrics.get(String(f.person_id))!].slice(0, L.workflowMetrics) } as After);
      }
      if (nameless) skip("Contacts", `${nameless} Contact${nameless === 1 ? "" : "s"}`, "Left out: no name that fits the file.");
      skip("Contacts", "chat links and phone numbers", "Stay behind: a Contact travels with a name and an email address only.");
    }
    const seen = new Set<string>();
    let lostStandIns = 0;
    for await (const tokens of tokenPages()) for (const t of tokens) {
      if (!t.stand_in_id || t.stands_in_for) continue;
      const metric = metricLabel.get(Number(t.metric_id));
      const submitter = personLabel.get(String(t.submitter_id));
      const standIn = personLabel.get(String(t.stand_in_id));
      if (!metric) continue;
      if (!submitter || !standIn || submitter === standIn) { lostStandIns++; continue; }
      const key = `${metric}|${submitter}`;
      if (seen.has(key)) continue;
      seen.add(key);
      yield { kind: "standin", metric, submitter, standIn };
    }
    if (lostStandIns) skip("Stand-ins", `${lostStandIns} Stand-in${lostStandIns === 1 ? "" : "s"}`, "Left out: the submitter or the Stand-in is not a person of the file.");
  }

  // Scheduled Exports are not carried: a new Installation must not start writing files out on its own. Only their number is read.
  async function scheduledExports(): Promise<void> {
    const { count, error } = await db().from("scheduled_exports").select("id", { count: "exact", head: true }).eq("workspace_id", ws);
    if (error) throw new Error("The Scheduled Exports could not be counted.");
    if (count) skip("Scheduled Exports", `${count} Scheduled Export${count === 1 ? "" : "s"}`, "Stay behind: Scheduled Exports and their storage logins are not carried; set them up again.");
  }

  await scheduledExports();
  yield* notes();
  yield* locks();
  yield* actionsAndThreads();
  yield* snapshots();
  yield* alerts();
  yield* retentions();
  yield* people();
}

/** Whether these Metrics have anything only a version 10 file says: a value held or left out, a decided or waiting Approval, a Snapshot. */
export async function hasHeld(ws: string, ids: number[]): Promise<boolean> {
  for (let n = 0; n < ids.length; n += 200) {
    const some = ids.slice(n, n + 200);
    const found = await Promise.all([
      db().from("period_states").select("metric_id").eq("workspace_id", ws).in("metric_id", some).or("state.eq.approval,rejected.eq.true").limit(1),
      db().from("actions").select("id").eq("workspace_id", ws).in("metric_id", some).eq("purpose", "approval").limit(1),
    ]);
    for (const q of found) if (q.error) throw q.error;
    if (found.some((q) => q.data?.length)) return true;
  }
  const { data, error } = await db().from("dashboard_snapshots").select("id").eq("workspace_id", ws).limit(1);
  if (error) throw error;
  return Boolean(data?.length);
}
