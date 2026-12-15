// The Trial Summary (GLOSSARY: Trial Summary, Installation Admin, Trial Workspace): one email a day to the Installation
// Admins about the trials that started since the last one, and the scheduled job that sends it. Off unless the
// Installation Admin's switch (ZIFFR_TRIAL_SUMMARY) is on.
// Who: Installation Admins with a sign-in and a proven address, nobody else; there is no address to type.
// What: only what the Installation's Workspaces page shows them about a trial (name, Owners' names and email addresses,
// when it started and ends) and two counts. Never anything a Workspace holds, and never the name of a paying customer. The demo and
// Practice Workspaces are left out.
// Never twice: the stretch of time is claimed before anything is sent, and only one run can claim it.
// The names are typed by strangers: they are cut short, kept on one line and broken so that no mail app makes a link.
// An Owner's address is an account fact (proven at sign-in), not typed text: it is shown whole, as it is, only when it
// passes isAddress, on one line, with nothing that could be markup or a control character in it.
import { installationHref } from "./admin-address";
import { ziffrEmailHtml } from "./branded-email";
import { db } from "./db";
import { serverAdminAddresses } from "./installation-admins";
import { ownersOf } from "./installation-workspaces";
import { isAddress, mailEnabled, sendMail, smtpTransport, type MailTransport, type OutgoingMail } from "./mail";
import { unlinked } from "./mail-links";
import { neverRouted } from "./practice";
import { settingsInEffectFresh } from "./settings-in-effect";
import { DEMO_WORKSPACE_ID } from "./team";
import { neverLeft } from "./tips-send";
import { trialDay } from "./trial-words";
import { personBlocked } from "./user-block";

/** The most trials one summary names; the others are counted. */
const LINES = 20;
/** The hour (UTC) from which the day's summary goes out. */
const FROM_HOUR = 6;
/** How long a new trial waits before it is covered, so one still being saved is not passed over for good. */
const SETTLE_MS = 5 * 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One new trial as the summary names it. */
export type SummaryTrial = { name: string; owners: { name: string; email: string | null }[]; startedAt: string; endsAt: string };

const counted = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

// A name a stranger typed, as one short line that is no link.
const shown = (name: string) => {
  const line = unlinked(name.replace(/[\p{Cc}\p{Cf}<>]/gu, " ").replace(/\s+/g, " ").trim())
    .replace(/(\p{L}|\p{N})\.(?=\p{L}{2})/gu, "$1. ").replace(/@/g, " at ");
  return line.length > 60 ? `${line.slice(0, 59)}…` : line;
};

// An Owner as one short piece of text: the name, then the address if there is a valid one. The @ stays: the address is
// not a stranger's free text, and isAddress allows no space, angle bracket or control character.
const ownerShown = (o: { name: string; email: string | null }) => {
  const name = shown(o.name);
  const address = o.email && isAddress(o.email) && !/[\p{Cc}\p{Cf}<>\s]/u.test(o.email) && o.email.length <= 80 ? o.email : "";
  return address ? (name ? `${name}, ${address}` : address) : name;
};

/** The summary to one Installation Admin. `trials` are the newest first, at most 20 of the `total` that started;
 * `running` and `customers` are counts; `url` is the Installation's list of trials. */
export function trialSummaryMail(i: { to: string; url: string; trials: SummaryTrial[]; total: number; running: number; customers: number }): OutgoingMail {
  const subject = `${counted(i.total, "new trial")} on your Ziffr`;
  const figures = `${counted(i.running, "trial")} running, ${counted(i.customers, "paying customer")}.`;
  const lines = i.trials.slice(0, LINES).map((t) => {
    const owners = t.owners.slice(0, 3).map(ownerShown).filter(Boolean).join("; ");
    return `• ${shown(t.name) || "No name"}${owners ? ` (${owners})` : ""}: started ${trialDay(t.startedAt)}, ends ${trialDay(t.endsAt)}`;
  });
  const more = i.total - lines.length;
  const words = [
    "Hello,",
    `${counted(i.total, "trial")} started since the last summary.`,
    figures,
    [...lines, ...(more > 0 ? [`and ${more.toLocaleString("en-US")} more`] : [])].join("\n"),
    "There is nothing you need to do. Have a look if you are curious.",
  ].join("\n\n");
  const action = { url: i.url, label: "See the trials" };
  const sentBy = "Sent by Ziffr to Installation Admins. Switch it off in the Installation settings, under Trials.";
  const html = ziffrEmailHtml({ heading: subject, text: words, action, preheader: figures, sentBy });
  return { to: i.to, subject, text: `${words}\n\n${action.label}:\n<${action.url}>\n\n${sentBy}`, html, action };
}

/** The Installation Admins who can be mailed: added on the page or named on the server, with a sign-in. */
async function adminAddresses(): Promise<string[]> {
  const added = await db().from("installation_admins").select("person_id");
  if (added.error) throw new Error("The Installation Admins could not be read.");
  const columns = "id, email, auth_user_id, erased_at";
  const [byId, byAddress] = await Promise.all([
    db().from("profiles").select(columns).in("id", (added.data ?? []).map((a) => a.person_id as string)),
    db().from("profiles").select(columns).in("email", serverAdminAddresses()),
  ]);
  if (byId.error || byAddress.error) throw new Error("The Installation Admins could not be read.");
  const out = new Map<string, string>();
  for (const p of [...(byId.data ?? []), ...(byAddress.data ?? [])]) {
    const email = p.email as string | null;
    if (!p.auth_user_id || p.erased_at || !email || !isAddress(email) || neverRouted(email) || (await personBlocked(p.id as string))) continue;
    out.set(email.toLowerCase(), email);
  }
  return [...out.values()];
}

/** The two counts: trials running, reckoned as the Usage totals behind the Overview's "Trials running" are, and
 * Organisations with a paid plan. `excluded` is the Workspace left out of every figure. */
async function figures(excluded: string): Promise<{ running: number; customers: number }> {
  const [running, customers] = await Promise.all([
    db().from("workspaces").select("id", { count: "exact", head: true }).not("trial_ends_at", "is", null).is("trial_kept_at", null)
      .neq("id", DEMO_WORKSPACE_ID).neq("id", excluded).is("practice_for", null),
    db().from("organisations").select("id, workspaces!inner(id)", { count: "exact", head: true }).eq("paid_plan", true)
      .neq("workspaces.id", DEMO_WORKSPACE_ID).neq("workspaces.id", excluded).is("workspaces.practice_for", null),
  ]);
  if (running.error || customers.error) throw new Error("The figures could not be counted.");
  return { running: running.count ?? 0, customers: customers.count ?? 0 };
}

/** The trials started after `after` and up to `until`, newest first: the first 20 and how many there are. */
async function started(after: string, until: string): Promise<{ trials: SummaryTrial[]; total: number }> {
  const { data, count, error } = await db().from("workspaces").select("id, name, trial_started_at, trial_ends_at", { count: "exact" })
    .gt("trial_started_at", after).lte("trial_started_at", until).not("trial_ends_at", "is", null)
    .neq("id", DEMO_WORKSPACE_ID).is("practice_for", null).order("trial_started_at", { ascending: false }).order("id").limit(LINES);
  if (error) throw new Error("The new trials could not be read.");
  const owners = await ownersOf((data ?? []).map((w) => w.id as string));
  const trials = (data ?? []).map((w) => ({
    name: w.name as string, owners: owners.get(w.id as string) ?? [],
    startedAt: w.trial_started_at as string, endsAt: w.trial_ends_at as string,
  }));
  return { trials, total: count ?? trials.length };
}

/** Sends the day's Trial Summary where one is due. For Ziffr's own scheduler: it acts for no person and answers counts
 * only. Switched off (or no mail) forgets where it was, so trials from meanwhile are never told. */
export async function trialSummaryJob(opts: { now?: Date; transport?: MailTransport } = {}): Promise<{ sent: number; failed: number }> {
  const now = opts.now ?? new Date();
  const result = { sent: 0, failed: 0 };
  const settings = await settingsInEffectFresh();
  const table = () => db().from("trial_summary_state");
  if (settings.ZIFFR_TRIAL_SUMMARY?.trim().toLowerCase() !== "true" || !mailEnabled(settings)) {
    const { error } = await table().delete().eq("one", true);
    if (error) throw new Error("The Trial Summary's state could not be cleared.");
    return result;
  }
  const { error: unmade } = await table().upsert({ one: true, covered_until: now.toISOString() }, { onConflict: "one", ignoreDuplicates: true });
  const { data: state, error: unread } = await table().select("covered_until, day").eq("one", true).maybeSingle();
  if (unmade || unread || !state) throw new Error("The Trial Summary's state could not be read.");
  const today = now.toISOString().slice(0, 10);
  const after = state.covered_until as string;
  const until = new Date(now.getTime() - SETTLE_MS).toISOString();
  if (now.getUTCHours() < FROM_HOUR || (state.day && state.day >= today) || Date.parse(until) <= Date.parse(after)) return result;
  // Everything is read before the claim, so a read that fails leaves the day to the next run.
  const found = await started(after, until);
  const to = found.total ? await adminAddresses() : [];
  const left = settings.ZIFFR_USAGE_EXCLUDE_WORKSPACE?.trim() ?? "";
  const counts = found.total ? await figures(UUID.test(left) ? left : DEMO_WORKSPACE_ID) : { running: 0, customers: 0 };
  // One run wins: the row must still say what was read above.
  const { data: mine, error: unclaimed } = await table().update({ covered_until: until, day: today }).eq("one", true).eq("covered_until", after).select("one");
  if (unclaimed) throw new Error("The Trial Summary could not be claimed.");
  if (!mine?.length) return result;
  const path = "/installation/workspaces?filter=trial";
  const href = installationHref(path);
  const url = href === path ? `${String(settings.ZIFFR_SITE_URL).replace(/\/+$/, "")}${path}` : href;
  for (const address of to) {
    try {
      await sendMail(trialSummaryMail({ to: address, url, ...found, ...counts }), null, opts.transport ?? smtpTransport);
      result.sent++;
    } catch (e) {
      result.failed++;
      // The mail server was never reached and nobody has it yet: the next run tries again. Once one has gone out the
      // claim stays, so nobody is ever told of a trial twice.
      if (neverLeft(e) && !result.sent) {
        await table().update({ covered_until: after, day: state.day }).eq("one", true).eq("covered_until", until);
        break;
      }
    }
  }
  if (result.failed) console.error(`Trial summary: ${result.failed} could not be sent.`);
  return result;
}
