// "Set up and ask" (spec 0080, ticket 13; GLOSSARY: Pack, Submitter, Prompt, Combined Prompt, Test Message, Trial
// Workspace, Outbox): right after a guided set-up an Owner or Admin may send the first request for the current period to
// the people who submit what was made, with a test copy to themself first. This replaces the rule that a first value of
// one's own comes before colleagues are asked, except where a Trial Workspace's invitations are still locked: there
// nothing is asked and the steps stay as they were (`askingOpen`).
// Security: this sends messages to other people on a person's press, so the browser names nothing but the install and
// whether the test copy is wanted. Who is asked is read here, from the Submitters of the Metrics this install's Set ups
// made, never from the browser; only Owners and Admins, never a key, never the demo or a Practice Workspace. Someone who
// is not a Submitter of one of them is never asked, and the person pressing is not asked (they get the test copy: the
// fixed Test Message to their own address only, under its own limits). Everything else is the Prompt's own path
// (deliverPrompt): one who stopped requests by email is held back with that reason, a trial holds back what it holds
// back, and the sender's limits stay. One press asks each person once: a Metric is claimed in the database
// (claim_ask_now), so two presses at once, or two people pressing, send one request, and a figure already asked for this
// period is not asked again. What comes back is names the person sees (their Submitters') and a state, never an address.
import { Forbidden, Refused, type Actor } from "./actor";
import { shownReason } from "./ask-now";
import { startAsking, stepOf } from "./asking-run";
import { db } from "./db";
import { deliverPrompt } from "./deliveries";
import { yearStartFor } from "./fiscal-year";
import { packAfter, type PackAfter } from "./pack-after";
import { setupPeople } from "./pack-setup-build";
import { askingOpen } from "./pack-ask-gate";
import { assertSetsUp } from "./pack-setup-install";
import { periodStart } from "./periods";
import { sendTestMessage, type TestMessageResult } from "./test-message";
import type { Period } from "./types";
import { workspaceToday } from "./workspace-clock";

/** At most this many people are asked by one press. */
export const ASK_AT_ONCE_MOST = 50;

/** What became of one person's request: on its way, kept in the Outbox (with why), held back because they stopped it, or
 * not sent again because it was asked a moment ago. */
export type PackAsked = { id: string; name: string; state: "asked" | "kept" | "stopped" | "already"; note: string | null };

/** What one press of "Set up and ask" came to. */
export type PackAskResult = {
  asked: PackAsked[];
  /** What became of the test copy, or null where none was wanted. */
  test: TestMessageResult | null;
  /** Why nobody was asked, in words, when that is so. */
  why: string | null;
};

/** The Metrics each other Submitter is asked for: people send them (they are not computed), the person pressing is
 * left out, and only Metrics the actor owns or may edit count, never ones merely shared with them (as `canAskNow`). */
function toAsk(actor: Actor, a: PackAfter): Map<string, number[]> {
  const out = new Map<string, number[]>();
  const sent = new Set(a.metrics.filter((m) => m.provided && m.edits).map((m) => m.id));
  for (const s of a.submitters) {
    if (s.person === actor.personId || !sent.has(s.metric)) continue;
    out.set(s.person, [...(out.get(s.person) ?? []), s.metric]);
  }
  return out;
}

/** Asks the people of a Pack's set-up for the current period at once, after a test copy to the person pressing when
 * `test` is true. `installId` and `test` are a browser's: the install must be this Workspace's and `test` a boolean.
 * Where asking is not open (see `askingOpen`) nothing is sent and `why` says so. */
export async function askAfterSetUp(actor: Actor, installId: unknown, test: unknown): Promise<PackAskResult> {
  assertSetsUp(actor);
  if (typeof installId !== "number" || typeof test !== "boolean") throw new Forbidden();
  const a = await packAfter(actor, installId);
  const ws = actor.workspaceId;
  if (!(await askingOpen(actor))) return { asked: [], test: null, why: "Nobody can be asked yet. Send one value yourself first." };
  const wanted = toAsk(actor, a);
  if (wanted.size > ASK_AT_ONCE_MOST) throw new Refused(`That would ask more than ${ASK_AT_ONCE_MOST} people. Ask from the Metrics instead.`);
  const people = await setupPeople(actor);
  // The test copy goes first, to the person pressing and nobody else, under its own limits (it says which when one holds).
  const testResult = test ? await sendTestMessage(actor, "email") : null;
  if (!wanted.size) return { asked: [], test: testResult, why: "Nobody else sends these numbers yet." };

  const today = await workspaceToday(ws);
  const run = startAsking(ws, today);
  const step = stepOf(run);
  const out: PackAsked[] = [];
  for (const [person, metricIds] of wanted) {
    const who = people.get(person);
    if (!who) continue;
    const fresh: number[] = [];
    for (const metricId of metricIds) {
      const metric = a.metrics.find((m) => m.id === metricId)!;
      const period = periodStart(today, metric.metric.period as Period, await yearStartFor(ws, metric.metric.period as Period));
      const { count } = await db().from("prompts").select("id", { count: "exact", head: true }).eq("workspace_id", ws).eq("metric_id", metricId).eq("submitter_id", person).eq("period_start", period);
      if (count) continue;
      // One claim for each Metric, in the database: a second press, or another person's at the same moment, finds it taken.
      const { data: claimed, error } = await db().rpc("claim_ask_now", { p_metric: metricId });
      if (error) throw new Error("Asking did not work. Try again.");
      if (claimed) fresh.push(metricId);
    }
    if (!fresh.length) { out.push({ id: person, name: who.name, state: "already", note: null }); continue; }
    let state: PackAsked["state"] = "kept";
    for (const metricId of fresh) {
      const sent = await deliverPrompt({ into: step.into, metricId, submitterId: person, senderId: actor.personId, queue: true, requested: true }).catch((e: unknown) => {
        console.error("Set up and ask could not make a Prompt:", (e as Error).message);
        return false as const;
      });
      if (!sent) continue;
      if (sent.stopped) { if (state === "kept") state = "stopped"; continue; }
      // A request no way reaches waits in the Outbox, and is said so.
      if (sent.state === "sent" || sent.state === "queued") state = "asked";
    }
    out.push({ id: person, name: who.name, state, note: null });
  }
  await run?.flush();
  // Why one was kept: only reasons Ziffr wrote itself pass (shownReason).
  const kept = out.filter((o) => o.state === "kept" || o.state === "stopped");
  if (kept.length) {
    const { data } = await db().from("deliveries").select("recipient_id, last_error").eq("workspace_id", ws).eq("kind", "prompt").in("recipient_id", kept.map((k) => k.id)).order("id", { ascending: false }).limit(200);
    for (const k of kept) k.note = shownReason((data ?? []).find((d) => d.recipient_id === k.id)?.last_error as string | null);
  }
  return { asked: out, test: testResult, why: out.every((o) => o.state === "already") ? "They were asked a moment ago." : null };
}
