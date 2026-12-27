// The app's own mails about the Plan and billing of an Organisation (GLOSSARY: Billing Owner, Organisation Admin, Plan; spec 0114a
// sections 1 and 3, ticket #3032). Ziffr Cloud mails the Billing Owner about a payment problem, a planned change or the Plan ending;
// Cloud never learns the Admins' addresses, so the copy to every other Organisation Admin is sent here, when the push changes.
// Also: "billing moved" (every Admin when the holder left, the old holder when they lost it by consent) and the one-time mails to people
// who held billing for a Workspace before it moved to the Organisation. Only while the Installation switch is on.
// Who gets mail: an Organisation Admin or a holder who still holds a role in the Organisation, is not paused there and whose account is
// not blocked; never the Billing Owner a copy is about (they have Cloud's own mail). Each person is told once per thing: a mark is
// written before the send and removed when it fails, so a repeated push sends nothing and a failed mail is tried again. A mail
// names the Organisation, the Billing Owner and the day, never a figure, an address of someone else or any Workspace content.
// Nothing here throws into the caller: an unsent copy never undoes a push or a change of billing.
import { mailName } from "./mail-links";
import { billingAtOrganisationOnFresh } from "./billing-at-organisation";
import { ziffrEmailHtml } from "./branded-email";
import { db } from "./db";
import { mailEnabled, sendMail, type MailTransport } from "./mail";
import { effectiveBillingOwnerOf } from "./organisation-billing";
import { settingsInEffectFresh } from "./settings-in-effect";
import { DEMO_WORKSPACE_ID } from "./team";
import { personBlocked } from "./user-block";

let transport: MailTransport | undefined;
/** Tests only: sends through this transport instead of the real one; call with nothing to put it back. */
export function setBillingMailTransport(t?: MailTransport): void { transport = t; }

type Kind = "payment_problem" | "scheduled" | "ended" | "migration" | "moved";
type Plan = { paymentEndsOn: string | null; scheduledOn: string | null; scheduledSize: string | null };

const day = (iso: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));

async function nameOf(personId: string | null): Promise<string> {
  if (!personId) return "Someone";
  const { data } = await db().from("profiles").select("name").eq("id", personId).maybeSingle();
  return (data?.name as string | null) || "Someone";
}

async function organisationName(organisationId: string): Promise<string> {
  const { data } = await db().from("organisations").select("name").eq("id", organisationId).maybeSingle();
  return (data?.name as string | null) || "your Organisation";
}

/** May this person be mailed about the Organisation: holds a role there, is not paused there, account not blocked; with an address. */
async function mailableAddress(organisationId: string, personId: string): Promise<string | null> {
  const held = await db().rpc("organisation_person_holds_role", { p_org: organisationId, p_person: personId });
  if (held.error || held.data !== true) return null;
  if (await personBlocked(personId)) return null;
  const { data } = await db().from("profiles").select("email").eq("id", personId).maybeSingle();
  return (data?.email as string | null) || null;
}

/** Every Organisation Admin except the person given (the Billing Owner, who has Cloud's mail). */
async function adminsExcept(organisationId: string, except: string | null): Promise<string[]> {
  const { data, error } = await db().from("organisation_admins").select("person_id").eq("organisation_id", organisationId);
  if (error) throw new Error("The Organisation's Admins could not be read.");
  return (data ?? []).map((r) => r.person_id as string).filter((id) => id !== except);
}

type Told = "sent" | "skipped" | "failed";

/** Tells one person once: the mark is written first (a second caller finds it and sends nothing) and removed again if the mail fails.
 * "skipped": nothing to do (told before, not mailable, mail off); "failed": a send or a read went wrong, worth trying again. */
async function tellOnce(organisationId: string, kind: Kind, mark: string, personId: string, subject: string, paragraphs: string[]): Promise<Told> {
  try {
    // Fresh: a setting changed a moment ago counts at once, as it does for the switch itself.
    const settings = await settingsInEffectFresh();
    if (!mailEnabled(settings)) return "skipped";
    const to = await mailableAddress(organisationId, personId);
    if (!to) return "skipped";
    const key = { organisation_id: organisationId, kind, mark: mark.slice(0, 80), person_id: personId };
    const { data, error } = await db().from("organisation_billing_mail_marks").upsert(key, { onConflict: "organisation_id,kind,mark,person_id", ignoreDuplicates: true }).select("person_id");
    if (error) return "failed";
    if (!data?.length) return "skipped";
    try {
      const text = paragraphs.join("\n\n");
      const site = String(settings.ZIFFR_SITE_URL ?? "").replace(/\/+$/, "");
      const action = site ? { label: "Open Ziffr", url: site } : undefined;
      await sendMail({ to, subject, text: action ? `${text}\n\n<${action.url}>` : text, html: ziffrEmailHtml({ text: action ? `${text}\n\n<${action.url}>` : text, ...(action ? { action } : {}), preheader: paragraphs[0].slice(0, 120), sentBy: "Sent by Ziffr because you look after an Organisation." }), ...(action ? { action } : {}) }, null, transport);
      return "sent";
    } catch {
      await db().from("organisation_billing_mail_marks").delete().match(key);
      console.error("Billing mail: one mail was not sent"); // never the error text: it may hold the address
      return "failed";
    }
  } catch {
    console.error("Billing mail: one person could not be told");
    return "failed";
  }
}

async function clearMarks(organisationId: string, kind: Kind): Promise<void> {
  await db().from("organisation_billing_mail_marks").delete().eq("organisation_id", organisationId).eq("kind", kind);
}

/** Tells every Admin but the person given; false when any mail failed (so the caller tries again later). */
async function copyToAdmins(organisationId: string, holder: string | null, kind: Kind, mark: string, subject: string, paragraphs: string[]): Promise<boolean> {
  let ok = true;
  for (const id of await adminsExcept(organisationId, holder)) if ((await tellOnce(organisationId, kind, mark, id, subject, paragraphs)) === "failed") ok = false;
  return ok;
}

/** After Ziffr Cloud pushed a Plan: tells every Organisation Admin except the Billing Owner about a payment problem, a planned change
 * or a Plan that ended, once per problem however often the same state is pushed. A problem that is gone is forgotten, so a new one tells again. */
export async function tellAdminsAboutPlan(organisationId: string, wasPaying: boolean): Promise<void> {
  try {
    if (!(await billingAtOrganisationOnFresh())) return;
    const { data, error } = await db().from("organisations").select("plan_payment_ends_on, plan_scheduled_on, plan_scheduled_size").eq("id", organisationId).maybeSingle();
    if (error || !data) return;
    const plan: Plan = { paymentEndsOn: (data.plan_payment_ends_on as string | null) ?? null, scheduledOn: (data.plan_scheduled_on as string | null) ?? null, scheduledSize: (data.plan_scheduled_size as string | null) ?? null };
    const paying = await db().rpc("organisation_is_paying", { p_organisation: organisationId });
    if (paying.error) return;
    const holder = await effectiveBillingOwnerOf(organisationId);
    const [org, who] = await Promise.all([organisationName(organisationId).then((n) => mailName(n)), nameOf(holder).then((n) => n && mailName(n))]);
    if (plan.paymentEndsOn) {
      await copyToAdmins(organisationId, holder, "payment_problem", plan.paymentEndsOn, `A payment for the Ziffr Plan of ${org} did not go through`, [
        `The last payment for the Ziffr Plan of ${org} did not go through.`,
        `${holder ? `${who} looks after billing for ${org} and has been told by email.` : `Nobody is named to look after billing for ${org}.`} If it is not put right by ${day(plan.paymentEndsOn)}, the Plan ends and ${org} goes back to the free Plan.`,
        holder ? `You do not need to do anything yet. If ${who} is away, you can ask them to update the payment method.` : "Nobody looks after billing at the moment, so please name someone who can update the payment method.",
      ]);
    } else await clearMarks(organisationId, "payment_problem");
    if (plan.scheduledOn) {
      const ending = plan.scheduledSize === null;
      await copyToAdmins(organisationId, holder, "scheduled", `${plan.scheduledOn}:${plan.scheduledSize ?? "end"}`, ending ? `The Ziffr Plan of ${org} is going to end` : `The Ziffr Plan of ${org} is going to change`, [
        ending ? `The Ziffr Plan of ${org} ends on ${day(plan.scheduledOn)}. After that, ${org} is on the free Plan.` : `The Ziffr Plan of ${org} changes on ${day(plan.scheduledOn)}, to the ${plan.scheduledSize} Plan.`,
        `${who} looks after billing for ${org} and has been told by email. If this is not what you expected, please ask them.`,
      ]);
    } else await clearMarks(organisationId, "scheduled");
    if (paying.data === true) await clearMarks(organisationId, "ended");
    else if (wasPaying) {
      await copyToAdmins(organisationId, holder, "ended", "ended", `The Ziffr Plan of ${org} has ended`, [
        `The paid Plan of ${org} has ended. ${org} is on the free Plan now.`,
        `${who} looks after billing for ${org} and has been told by email. They can start a Plan again whenever you need one.`,
      ]);
    }
  } catch {
    console.error("Billing mail: the Plan copy could not be sent");
  }
}

/** Remembers whom the Admins were last told holds billing, without a mail (the starting point, or after a change that was announced). */
async function remember(organisationId: string, holder: string | null): Promise<void> {
  await db().from("organisation_billing_told").upsert({ organisation_id: organisationId, holder, told_at: new Date().toISOString() }, { onConflict: "organisation_id", ignoreDuplicates: true });
}

/** Tells who now holds billing when it changed since the last time: every Admin when the old holder left, the old holder when they
 * lost it by consent and are still here. The first look only writes the starting point. `previous` is the holder before a change the
 * caller just made, for an Organisation not yet looked at. The told holder moves on only once every mail went, so a failed send is
 * tried again by the next run; the per-person marks (named by the change, so A to B to A to B tells again) keep it from sending twice,
 * also when two runs overlap. Never throws. */
export async function announceBillingMoved(organisationId: string, previous?: string | null): Promise<boolean> {
  try {
    if (!(await billingAtOrganisationOnFresh())) return false;
    const now = await effectiveBillingOwnerOf(organisationId);
    const { data } = await db().from("organisation_billing_told").select("holder, told_at").eq("organisation_id", organisationId).maybeSingle();
    const old = data ? ((data.holder as string | null) ?? null) : previous;
    if (old === undefined) { await remember(organisationId, now); return false; }
    if (old === now) { if (!data) await remember(organisationId, now); return false; }
    const [org, who] = await Promise.all([organisationName(organisationId).then((n) => mailName(n)), nameOf(now).then((n) => n && mailName(n))]);
    const stillHere = old ? (await db().rpc("organisation_person_holds_role", { p_org: organisationId, p_person: old })).data === true : false;
    // One change, one mark: the day the last state was recorded belongs to it. Never an address or a name.
    const mark = `${old ?? "none"}>${now ?? "none"}@${data ? String(data.told_at) : "new"}`.slice(-80);
    const sentOk = stillHere && old
      ? (await tellOnce(organisationId, "moved", mark, old, `You no longer look after billing for ${org}`, [
        now ? `${who} now looks after billing for ${org}, so the invoices and the payment method are theirs from now on.` : `Nobody is named to look after billing for ${org} at the moment.`,
        "Your own access to Ziffr has not changed.",
      ])) !== "failed"
      : await copyToAdmins(organisationId, null, "moved", mark, `Billing for ${org} has a new person`, now ? [
        `${who} now looks after billing for ${org}: the Plan, invoices and the payment method.`,
        "An Organisation Admin can name someone else.",
      ] : [
        `Nobody is named to look after billing for ${org} at the moment.`,
        "An Organisation Admin can name someone.",
      ]);
    if (!sentOk) return false;
    const stamp = new Date().toISOString();
    if (data) {
      const u = db().from("organisation_billing_told").update({ holder: now, told_at: stamp }).eq("organisation_id", organisationId);
      await (old === null ? u.is("holder", null) : u.eq("holder", old));
    } else await remember(organisationId, now);
    return true;
  } catch {
    console.error("Billing mail: the change of billing could not be announced");
    return false;
  }
}

/** The one-time mails of the move to billing at the Organisation: each person who held billing for a Workspace before, was not made
 * the Billing Owner and still holds a role, is told what changed and who holds billing now. Only where several different people held it.
 * Only the Workspaces the move looked at (not the demo, a Practice or a Showcase Workspace: the same as the backfill), and only once per
 * Organisation: the pass is recorded when it has run, so a Workspace added later never starts it again. */
export async function sendBillingMigrationMails(organisationId: string): Promise<number> {
  try {
    if (!mailEnabled(await settingsInEffectFresh())) return 0; // not done: the mails go once mail works
    const state = await db().from("organisation_billing_told").select("migration_done_at").eq("organisation_id", organisationId).maybeSingle();
    if (state.error || state.data?.migration_done_at) return 0;
    const ws = await db().from("workspaces").select("id").eq("organisation_id", organisationId).is("practice_for", null).is("showcase_id", null).neq("id", DEMO_WORKSPACE_ID);
    if (ws.error) return 0;
    const valid: string[] = [];
    if (ws.data?.length) {
      const rows = await db().from("workspace_billing").select("billing_owner_id").in("workspace_id", ws.data.map((w) => w.id as string)).not("billing_owner_id", "is", null);
      if (rows.error) return 0;
      for (const id of new Set((rows.data ?? []).map((r) => r.billing_owner_id as string))) {
        const held = await db().rpc("organisation_person_holds_role", { p_org: organisationId, p_person: id });
        if (held.error) return 0;
        if (held.data === true) valid.push(id);
      }
    }
    const holder = await effectiveBillingOwnerOf(organisationId);
    let told = 0, ok = true;
    if (valid.length >= 2) {
      const [org, who] = await Promise.all([organisationName(organisationId).then((n) => mailName(n)), nameOf(holder).then((n) => n && mailName(n))]);
      for (const id of valid.filter((v) => v !== holder)) {
        const r = await tellOnce(organisationId, "migration", "migration", id, `Billing for ${org} is now with one person`, [
          `Billing for ${org} used to be handled Workspace by Workspace. Now one person looks after it for the whole Organisation, and that is ${who}.`,
          "Nothing is lost and nothing needs doing. Your Workspaces keep working as before, and the Plan stays as it was.",
          `${who} can offer billing to someone else, and you can say yes if it is offered to you.`,
        ]);
        if (r === "sent") told++; else if (r === "failed") ok = false;
      }
    }
    if (ok) {
      await remember(organisationId, holder); // the row the pass is recorded on (kept when it exists)
      await db().from("organisation_billing_told").update({ migration_done_at: new Date().toISOString() }).eq("organisation_id", organisationId);
    }
    return told;
  } catch {
    console.error("Billing mail: the migration mails could not be sent");
    return 0;
  }
}

/** The hourly job: looks at every Organisation that may hold a Plan, announces a holder who changed and sends the migration mails. Counts only; nothing while the switch is off. */
export async function runBillingMails(): Promise<{ organisations: number; moved: number; migration: number }> {
  const out = { organisations: 0, moved: 0, migration: 0 };
  if (!(await billingAtOrganisationOnFresh())) return out;
  let after: string | null = null;
  for (;;) {
    let q = db().from("organisations").select("id").eq("implicit", false).order("id").limit(200);
    if (after) q = q.gt("id", after);
    const { data, error } = await q;
    if (error || !data?.length) break;
    for (const o of data) {
      out.organisations++;
      if (await announceBillingMoved(o.id as string)) out.moved++;
      out.migration += await sendBillingMigrationMails(o.id as string);
    }
    after = data[data.length - 1].id as string;
  }
  return out;
}
