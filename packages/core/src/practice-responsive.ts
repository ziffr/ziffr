// Made-up people who answer, inside a Practice Workspace only (spec 0063; GLOSSARY: Practice Workspace, Made-up Person):
// when the person it was made for asks a made-up person a Question or gives them a Task, a short canned answer comes back
// after a moment, so they see it arrive on their own chosen channel. No AI: a handful of fixed words, picked by the id.
// SECURITY: scheduled only for an Action the Workspace's own person asked of someone made up in that same Workspace, and
// run again against those facts when it falls due. The answer is an ordinary reply or "done" from the made-up person, so
// the send path (practice.ts, practice_allows) still decides where it may go: only to the person, by a way they switched on.
import { db } from "./db";
import { practiceFor } from "./practice";
import { FROM_APP } from "./webhook-events";
import { finishTask, postReply } from "./threads";

/** How long a made-up person takes, in seconds: long enough to be seen to arrive, short enough to wait for. */
export const ANSWER_AFTER_SECONDS = 20;
const BATCH = 20;

const QUESTION_ANSWERS = [
  "Good question. Nothing unusual behind it: it is about what we expected.",
  "Yes, one thing: a large order slipped into this period from the one before.",
  "I checked with the team. It is a one-off, we do not expect it to repeat.",
  "Slightly lower than planned because two people were away. Back to normal next period.",
  "Can you give me until tomorrow? I want to look at the details before I say.",
];
const TASK_NOTES = [
  "Done. I added the note.",
  "Done, and I left a few words on what changed.",
  "All done on my side. Tell me if you need more.",
  "Done. It took a minute.",
];

/** The made-up person's words for this Action: the same ones each time for the same id, varied from one to the next. */
export function cannedAnswer(kind: "question" | "task", actionId: number): string {
  const words = kind === "question" ? QUESTION_ANSWERS : TASK_NOTES;
  return words[Math.abs(actionId) % words.length]!;
}

/** Whether this person was made up in this very Workspace (and so cannot sign in and belongs nowhere else). */
export async function madeUpIn(ws: string, personId: string): Promise<boolean> {
  const { data } = await db().from("profiles").select("made_up_in").eq("id", personId).maybeSingle();
  return data?.made_up_in === ws;
}

/** Notes that this Action, just asked by `askerId` of `assigneeId`, gets a made-up answer soon: only when the asker is the
 * person the Workspace was made for and the assignee was made up in it. Anything else leaves no trace. */
export async function scheduleMadeUpAnswer(ws: string, actionId: number, askerId: string, assigneeId: string, now = new Date()): Promise<boolean> {
  if (askerId === assigneeId || (await practiceFor(ws)) !== askerId || !(await madeUpIn(ws, assigneeId))) return false;
  const due = new Date(now.getTime() + ANSWER_AFTER_SECONDS * 1000);
  const { error } = await db().from("practice_replies").insert({ action_id: actionId, workspace_id: ws, due_at: due.toISOString() });
  if (error) return false;
  // At once in the same process where it can; the deliveries job takes it where the process is gone by then.
  const timer = setTimeout(() => { void runPracticeAnswers().catch(() => undefined); }, ANSWER_AFTER_SECONDS * 1000 + 500);
  timer.unref?.();
  return true;
}

/** Writes the made-up answers that have fallen due: each is claimed first, so it is written once. Returns how many. */
export async function runPracticeAnswers(now = new Date()): Promise<number> {
  const { data: due } = await db().from("practice_replies").select("action_id").is("claimed_at", null).lte("due_at", now.toISOString()).order("due_at").limit(BATCH);
  let done = 0;
  for (const row of due ?? []) {
    const { data: claimed } = await db().from("practice_replies").update({ claimed_at: now.toISOString() }).eq("action_id", row.action_id).is("claimed_at", null).select("action_id, workspace_id").maybeSingle();
    if (!claimed) continue;
    try { if (await answer(claimed.workspace_id as string, claimed.action_id as number)) done++; } catch { /* a thread that changed meanwhile is simply not answered */ }
  }
  return done;
}

/** One answer, after checking again that the Action is still open, still the person's, and still for someone made up. */
async function answer(ws: string, actionId: number): Promise<boolean> {
  const { data: a } = await db().from("actions").select("id, kind, status, asker_id, assignee_id, purpose").eq("id", actionId).eq("workspace_id", ws).maybeSingle();
  if (!a || a.status !== "open" || a.purpose !== null) return false;
  if ((await practiceFor(ws)) !== a.asker_id || !(await madeUpIn(ws, a.assignee_id as string))) return false;
  if (a.kind === "question") await postReply(ws, actionId, a.assignee_id as string, cannedAnswer("question", actionId), null, FROM_APP, false);
  else if (a.kind === "task") await finishTask(ws, actionId, a.assignee_id as string, FROM_APP, cannedAnswer("task", actionId));
  else return false;
  return true;
}
