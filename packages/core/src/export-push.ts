// Pushing Export Runs to their storage (GLOSSARY: Export Run; spec 0132, ticket #3518): each ready run into a folder of its
// own, the manifest last, again with growing waits until the files expire, then the Owners are told by email once.
// An SFTP server whose host key has changed stops the push at once.
// SECURITY: a push sends only what openExportRunFile hands out, so visibility, expiry and the Workspace are judged again
// right before every file, and the Installation's switch is read again too. The job is nobody: no person's rights are used.
// Nothing about the destination, the storage's answer or an address is logged or mailed.
import { mailName } from "./mail-links";
import { holdsBack } from "./held-sending";
import { db } from "./db";
import { openExportTarget, PUSH_PROBLEM_WORDS } from "./export-destinations";
import { openExportRunFile } from "./export-runs";
import { addressIn, brandedParts, mailOn, sendMail, type MailTransport } from "./mail";
import { putS3Object, type S3Problem } from "./s3-put";
import { exportPrivateHosts, exportPushAllowed } from "./scheduled-export-settings";
import { settingsInEffect, settingsInEffectFresh } from "./settings-in-effect";
import { putSftpFile, type SftpProblem } from "./sftp-put";
import { trialEnded } from "./trials";

const MANIFEST = "manifest.json";
const AT_ONCE = 200;
const RUNS_EACH = 10;
const SHARE_MS = 60_000;
const CLAIM_MS = 20 * 60_000;
const UNREAD = "The export could not be read.";

/** The wait after the nth failed attempt: 5 minutes, then three times as long each time, at most 6 hours. */
export const pushWaitMs = (attempts: number): number => Math.min(5 * 60_000 * 3 ** Math.max(0, attempts - 1), 6 * 3_600_000);

/** The folder of one run under the destination's prefix: its time and number, and the start of the export's id so that two
 * exports sharing a prefix never meet. */
export const pushFolder = (prefix: string, run: { createdAt: string; number: number; exportId: string }): string =>
  `${prefix}${new Date(run.createdAt).toISOString().slice(0, 19).replace(/:/g, "-")}Z-run-${run.number}-${run.exportId.slice(0, 8)}/`;

type Run = { id: string; workspace_id: string; export_id: string; number: number; created_at: string; files: { name: string }[] | null };
/** `stopped`: nothing was wrong with the storage (destination changed, files withdrawn, this call's time used up); try
 * again later. `off`: the Installation has switched sending off. */
type Outcome = "pushed" | "stopped" | "off" | "held" | S3Problem | SftpProblem;

/** Sends the files of one run to its S3-compatible storage or SFTP server, none of them past `until`. */
async function send(run: Run, until: number): Promise<Outcome> {
  // A Workspace that holds what goes out sends no run to storage, and never sends it later (spec 0136).
  if (await holdsBack(run.workspace_id, "webhook")) return "held";
  let target = await openExportTarget(run.workspace_id, run.export_id);
  if (!target) return "stopped";
  const version = target.updatedAt;
  const folder = pushFolder(target.prefix, { createdAt: run.created_at, number: run.number, exportId: run.export_id });
  // The manifest is the "done" file: last, and only when every other file has arrived.
  const names = (run.files ?? []).map((f) => f.name);
  for (const name of [...names.filter((n) => n !== MANIFEST), ...names.filter((n) => n === MANIFEST)]) {
    if (Date.now() >= until) return "stopped";
    const settings = await settingsInEffectFresh();
    if (!exportPushAllowed(settings)) return "off";
    const file = await openExportRunFile(run.workspace_id, run.id, name);
    if (!file) return "stopped";
    target = await openExportTarget(run.workspace_id, run.export_id);
    if (!target || target.updatedAt !== version) return "stopped";
    // The folder is that of the first look at the destination; a changed destination has stopped the run above.
    const problem = target.kind === "sftp"
      ? await putSftpFile(target, folder + name, file.content, exportPrivateHosts(settings), until)
      : await putS3Object(target, folder + name, file.content, exportPrivateHosts(settings), until);
    if (problem) return problem === "time" ? "stopped" : problem;
  }
  return names.length ? "pushed" : "stopped";
}

/** Pushes the waiting runs that are due for an attempt, one at a time, and sends nothing past `until`. Workspaces take
 * turns, and each has a share of the time (never less than `shareMs`) and of the number of runs in one call, so that one slow
 * storage does not hold up the others. Safe to call at the same moment from several places: a run is claimed first. */
export async function pushExportRuns(now = new Date(), until = Date.now() + 240_000, shareMs = SHARE_MS): Promise<{ pushed: number }> {
  let pushed = 0;
  if (!(await markSwitchedOff())) return { pushed };
  const { data, error } = await db().rpc("due_export_pushes", { p_now: now.toISOString(), p_per_workspace: RUNS_EACH, p_limit: AT_ONCE });
  if (error) throw new Error(UNREAD);
  const due = (data ?? []) as Run[];
  const share = Math.max(shareMs, (until - Date.now()) / Math.max(1, new Set(due.map((r) => r.workspace_id)).size));
  const spent = new Map<string, number>();
  for (const run of due) {
    const started = Date.now();
    if (started >= until) break;
    const used = spent.get(run.workspace_id) ?? 0;
    if (used >= share) continue;
    const claimed = await db().rpc("claim_export_push", { p_run: run.id, p_now: now.toISOString(), p_until: new Date(now.getTime() + CLAIM_MS).toISOString() });
    if (claimed.error) throw new Error(UNREAD);
    const claim = claimed.data as { claim: string; attempts: number } | null;
    if (!claim) continue;
    let outcome: Outcome = "stopped";
    try {
      outcome = await send(run, Math.min(until, started + share - used));
    } catch (e) {
      console.error("An Export Run could not be pushed:", run.id, e instanceof Error ? e.name : "unknown");
    }
    const released = { push_claim: null, push_claimed_until: null };
    const set = outcome === "held"
      ? { ...released, push_state: "cancelled", push_problem: null }
      : outcome === "pushed"
      ? { ...released, push_state: "pushed", pushed_at: new Date().toISOString(), push_problem: null }
      // A changed host key stops the push: nothing is tried again, and the Owners are told.
      : { ...released, ...(outcome === "sftp_host_key" ? { push_state: "failed" } : {}), push_next_at: new Date(now.getTime() + pushWaitMs(claim.attempts)).toISOString(), ...(outcome === "stopped" ? {} : { push_problem: outcome }) };
    // Only while the claim is still this one: a destination removed meanwhile has ended the push.
    const done = await db().from("export_runs").update(set).eq("id", run.id).eq("push_claim", claim.claim);
    if (done.error) console.error("The push of an Export Run could not be recorded:", run.id);
    spent.set(run.workspace_id, used + Date.now() - started);
    if (outcome === "pushed") pushed += 1;
  }
  return { pushed };
}

/** Whether sending is allowed, noted on the waiting runs, so that a run that ends while it is off is not blamed on the
 * storage. */
async function markSwitchedOff(): Promise<boolean> {
  const on = exportPushAllowed(await settingsInEffectFresh());
  const waiting = db().from("export_runs").update({ push_problem: on ? null : "off" }).eq("push_state", "waiting");
  const { error } = await (on ? waiting.eq("push_problem", "off") : waiting);
  if (error) throw new Error(UNREAD);
  return on;
}

/** Ends the pushes that can no longer happen (see settle_export_pushes in the database). */
export async function settleExportPushes(now = new Date()): Promise<void> {
  await markSwitchedOff();
  const { error } = await db().rpc("settle_export_pushes", { p_now: now.toISOString() });
  if (error) throw new Error(UNREAD);
}

type Failed = { id: string; number: number; export_name: string; created_at: string; push_problem: string | null };

const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeStyle: "short", timeZone: "UTC" }).format(new Date(iso));

/** The words of the email: which export, which runs, and what to do. No values and nothing about the destination. */
export function pushFailedMail(name: string, runs: readonly Failed[], site: string): { subject: string; text: string; action?: { label: string; url: string } } {
  name = mailName(name);
  const off = runs.length > 0 && runs.every((r) => r.push_problem === "off");
  const changed = runs.some((r) => r.push_problem === "sftp_host_key");
  const problem = changed ? "sftp_host_key" : runs.map((r) => r.push_problem).find((p): p is string => p !== null && p !== "off" && p in PUSH_PROBLEM_WORDS);
  const which = runs.slice(0, 10).map((r) => `run ${r.number} of ${day(r.created_at)} UTC`).join(", ") + (runs.length > 10 ? ` and ${runs.length - 10} more` : "");
  const action = site ? { label: "Open Ziffr", url: site } : undefined;
  if (off) {
    return {
      subject: `Your export "${name}" was not sent to your storage`,
      text: [
        "Hello,",
        `Sending files to storage is switched off on this Installation of Ziffr, so the files of the Scheduled Export "${name}" were not sent (${which}). Nothing is wrong with your storage.`,
        "What to do: ask whoever runs your Ziffr to switch sending files to storage on again. Then run this export once more, so that your storage gets fresh numbers.",
        ...(action ? [`<${action.url}>`] : []),
      ].join("\n\n"),
      ...(action ? { action } : {}),
    };
  }
  return {
    subject: `Your export "${name}" did not reach your storage`,
    text: [
      "Hello,",
      `${changed ? "Ziffr did not copy" : "Ziffr tried several times to copy"} the files of the Scheduled Export "${name}" to your storage${changed ? "" : ", but they did not arrive"} (${which}). Ziffr has now stopped trying for this.`,
      `What to do: ${problem ? PUSH_PROBLEM_WORDS[problem] : "Check that your storage is reachable and that the login may still write to it."} Then test the connection of this Scheduled Export and run it once more, so that your storage gets fresh numbers.`,
      "Later runs are not held up by this one: each is sent on its own.",
      ...(action ? [`<${action.url}>`] : []),
    ].join("\n\n"),
    ...(action ? { action } : {}),
  };
}

/** Tells the Owners of each Scheduled Export with runs that were given up, once per run: the runs are claimed in the update
 * itself, so two calls never send twice. Where no email left, the claim is given back for the next call. */
export async function mailFailedPushes(transport?: MailTransport): Promise<{ mailed: number }> {
  let mailed = 0;
  if (!(await mailOn())) return { mailed };
  const { data, error } = await db().from("export_runs").select("workspace_id, export_id").eq("push_state", "failed").is("push_mailed_at", null).order("export_id").limit(500);
  if (error) throw new Error(UNREAD);
  const site = String((await settingsInEffect()).ZIFFR_SITE_URL ?? "").replace(/\/+$/, "");
  for (const [exportId, ws] of new Map((data ?? []).map((r) => [r.export_id as string, r.workspace_id as string]))) {
    const claimed = await db().from("export_runs").update({ push_mailed_at: new Date().toISOString() })
      .eq("workspace_id", ws).eq("export_id", exportId).eq("push_state", "failed").is("push_mailed_at", null).select("id, number, export_name, created_at, push_problem");
    const runs = ((claimed.data ?? []) as Failed[]).sort((a, b) => a.number - b.number);
    if (!runs.length) continue;
    let sent = 0;
    let tried = 0;
    try {
      if (await trialEnded(ws)) continue;
      const mail = pushFailedMail(runs[runs.length - 1].export_name, runs, site);
      const owners = await db().from("memberships").select("user_id").eq("workspace_id", ws).eq("role", "owner");
      if (owners.error) throw new Error(UNREAD);
      for (const o of owners.data ?? []) {
        const to = await addressIn(ws, o.user_id as string);
        if (!to) continue;
        tried += 1;
        try {
          await sendMail({ to, ...mail, ...(await brandedParts(ws, mail)) }, ws, transport);
          sent += 1;
        } catch {
          console.error("Export push: an email was not sent", exportId); // never the error text: it may hold the address
        }
      }
    } catch (e) {
      tried = 1;
      console.error("Export push: the Owners could not be told", exportId, e instanceof Error ? e.name : "unknown");
    }
    if (tried && !sent) await db().from("export_runs").update({ push_mailed_at: null }).eq("workspace_id", ws).in("id", runs.map((r) => r.id));
    mailed += sent;
  }
  return { mailed };
}
