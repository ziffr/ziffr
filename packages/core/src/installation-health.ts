// Installation Health (spec 0066; GLOSSARY: Installation Health, Installation Admin): whether the Installation does its
// own work, told from what Ziffr records anyway: the latest recorded run of each job that records one, and how many
// messages wait or failed. Counts and times only: no Workspace, person, message or error text. Nothing is asked of any
// other server.
import { db } from "./db";
import { mailboxFrom } from "./mailbox";
import { settingsInEffect } from "./settings-in-effect";
import { assertInstallationAdmin, type InstallationActor } from "./installation-admins";

/** Minutes a message may be due before the page says that sending is behind: the job runs every five. */
export const SENDING_LATE_MINUTES = 30;

/** One background job: what it is, how often the clock calls it, what its latest record stands for, when that was (a
 * day for the usage figures) and, where it records failures, how many in 7 days. */
export type HealthJob = { id: string; name: string; every: string; recorded: string; at: string | null; day: string | null; failed: number | null };

/** What the Health page shows. `late` says that messages have been due for longer than the job's interval explains. */
export type InstallationHealth = {
  jobs: HealthJob[]; waiting: number; waitingSince: string | null; late: boolean;
  failed: { channel: string; day: number; week: number }[];
};

type Found = {
  workflows_at: string | null; workflows_failed_7d: number; deliveries_at: string | null; waiting: number; waiting_since: string | null;
  failed: { channel: string; day: number; week: number }[]; retention_at: string | null; retention_failed_7d: number; usage_day: string | null;
  keys_at: string | null; heads_ups_at: string | null; demo_at: string | null;
};

/** The Installation's health now. Installation Admins only. */
export async function installationHealth(actor: InstallationActor, now = new Date()): Promise<InstallationHealth> {
  await assertInstallationAdmin(actor);
  const { data, error } = await db().rpc("installation_health");
  if (error || !data) throw new Error("The Installation's health could not be read.");
  const f = data as Found;
  // Replies from the Mailbox (spec 0083): shown only where one is set up; a failure shows in plain words, never an address or password.
  const { data: box } = mailboxFrom(await settingsInEffect()) ? await db().from("mailbox_health").select("ok_at, failed_at, failure, failures_in_row, note").eq("id", 1).maybeSingle() : { data: null };
  const failing = box?.failure && box.failures_in_row > 0 ? ` Failing now: ${box.failure}` : "";
  const waiting = box?.note ? ` ${box.note}` : "";
  // The two mail tests (spec 0083): when each last worked and last failed, in the fixed plain words; shown once one was run.
  const { data: tests } = await db().from("installation_mail_tests").select("test, ok_at, failed_at, failure");
  const testJob = (test: "send" | "receive", name: string): HealthJob[] => {
    const t = (tests ?? []).find((x) => x.test === test);
    if (!t) return [];
    const failed = t.failed_at && (!t.ok_at || new Date(t.failed_at as string) > new Date(t.ok_at as string));
    const last = t.failed_at ? ` Last failure ${new Date(t.failed_at as string).toISOString().slice(0, 16).replace("T", " ")} UTC: ${t.failure}` : "";
    return [{ id: `test-${test}`, name, every: "When you press it", recorded: `the latest success.${failed ? " Failing now." : ""}${last}`, at: (t.ok_at as string | null) ?? null, day: null, failed: null }];
  };
  const job = (id: string, name: string, every: string, recorded: string, at: string | null, failed: number | null = null): HealthJob => ({ id, name, every, recorded, at, day: null, failed });
  return {
    jobs: [
      job("workflows", "Workflows: requests for values and reminders", "Every hour", "the latest scheduled run of a Workflow", f.workflows_at, Number(f.workflows_failed_7d)),
      job("deliveries", "Sending messages", "Every five minutes", "the latest message sent or tried", f.deliveries_at),
      ...(mailboxFrom(await settingsInEffect()) ? [job("replies", "Replies by email: the mailbox", "Every minute", `the latest successful check.${failing}${waiting}`, box?.ok_at ?? null, box?.failures_in_row ?? 0)] : []),
      ...testJob("send", "Send a test email"),
      ...testJob("receive", "Receive a test email"),
      job("keys", "Encrypting with Workspace Keys", "Every five minutes", "the latest Workspace it looked through", f.keys_at),
      job("heads-ups", "Heads-ups", "Every hour", "the latest Workspace it scanned", f.heads_ups_at),
      job("retention", "Retention", "Once a day", "the latest Metric it worked on", f.retention_at, Number(f.retention_failed_7d)),
      { ...job("usage", "Usage figures", "Once a day", "the latest day counted", null), day: f.usage_day },
      ...(f.demo_at ? [job("demo", "Demo reset", "Once a day, or after changes", "the latest fresh start of the demo", f.demo_at)] : []),
    ],
    waiting: Number(f.waiting), waitingSince: f.waiting_since,
    late: f.waiting_since !== null && now.getTime() - new Date(f.waiting_since).getTime() > SENDING_LATE_MINUTES * 60_000,
    failed: (f.failed ?? []).map((x) => ({ channel: String(x.channel), day: Number(x.day), week: Number(x.week) })),
  };
}
