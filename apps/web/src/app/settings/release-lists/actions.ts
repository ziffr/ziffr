"use server";
// Release Lists, the Owner's screen (spec 0081, GLOSSARY: Release List, Release, Publisher Domain): thin calls into
// ee/release-lists, which hold the rules and check again that the person is an Owner and that Feature Access allows it.
// Every call acts as the current person; the demo refuses every write before anything is touched. What comes back is only
// what the Owner sees: their own claim, lists and notice counts. The address notices link to is the configured site
// address, never a request header. Inputs come from a browser, so shapes and sizes are checked here as well.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { SITE_URL } from "@/lib/sign-in";
import { Refused } from "@ziffr/core/actor";
import { refuseInDemo } from "@ziffr/core/demo";
import {
  addMetricToReleaseList, createReleaseList, eraseRecipientData, hideRecipientView, inviteRecipient, revokeRecipient, previewAddMetricToReleaseList, publishReleaseAndNotify, removePublisherDomain,
  sendReleaseNotices, setReleaseReminder, startPublisherDomain, verifyPublisherDomain, withdrawRelease,
} from "@ziffr/ee-release-lists";

const PAGE = "/connectors/going-out/release-lists";
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const refresh = () => revalidatePath(PAGE);

/** A string of the stated length, or a plain refusal: a browser may send anything. */
function text(v: unknown, what: string, max: number): string {
  const t = typeof v === "string" ? v.trim() : "";
  if (t.length < 1 || t.length > max) throw new Refused(`${what} is needed, up to ${max} characters.`);
  return t;
}
/** An id the core made, or a plain refusal. */
function id(v: unknown): string {
  if (typeof v !== "string" || !UUID.test(v)) throw new Refused("That list or Release was not found. Reload the page.");
  return v;
}
/** A whole number that names a Metric, or a plain refusal. */
function metric(v: unknown): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 1) throw new Refused("Choose a Metric.");
  return v;
}

/** One email address, or a plain refusal: one line, no list, no name with brackets; the core checks it again. */
function address(v: unknown): string {
  const t = text(v, "An email address", 254);
  if (/[\s,;<>]/.test(t) || t.split("@").length !== 2) throw new Refused("Enter one email address.");
  return t;
}

/** Claims a domain and returns the TXT record to add. */
export async function startDomain(domain: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    const r = await startPublisherDomain(actor, { domain: text(domain, "The domain", 253) });
    refresh();
    return r;
  });
}

/** Looks for the TXT record now; says whether the domain is verified, and in plain words why not when it is not. */
export async function checkDomain() {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    const r = await verifyPublisherDomain(actor);
    refresh();
    return r;
  });
}

/** Lets go of the claimed domain. */
export async function releaseDomain() {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    await removePublisherDomain(actor);
    refresh();
  });
}

/** Makes an empty Release List. */
export async function makeList(name: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    const r = await createReleaseList(actor, { name: text(name, "The list's name", 120) });
    refresh();
    return r;
  });
}

/** Says who would gain access if this Metric were added to the list. Changes nothing. */
export async function previewAddMetric(listId: string, metricId: number) {
  return attempt(async () => previewAddMetricToReleaseList(await currentActor(), id(listId), metric(metricId)));
}

/** Adds a Metric to a list; `confirmed` is the Owner's yes after being told who would gain access. */
export async function addMetric(listId: string, metricId: number, confirmed: boolean) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    await addMetricToReleaseList(actor, id(listId), metric(metricId), confirmed === true);
    refresh();
  });
}

/** Publishes a Release with its reason and tells the list's Recipients. */
export async function publish(listId: string, metricId: number, reason: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    const r = await publishReleaseAndNotify(actor, id(listId), metric(metricId), text(reason, "The reason", 500), { base: SITE_URL });
    refresh();
    return r;
  });
}

/** Sets how often the Owner is reminded to publish on a list (null for off) and how many working days after the period ends. The core accepts only its own words and 0 to 20. */
export async function setReminder(listId: string, every: string | null, workingDays: number) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    await setReleaseReminder(actor, id(listId), every, workingDays);
    refresh();
  });
}

/** Withdraws a Release, with a reason. */
export async function withdraw(releaseId: string, reason: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    await withdrawRelease(actor, id(releaseId), text(reason, "The reason", 500));
    refresh();
  });
}

/** Tries the notices of a Release again, for those not told yet. */
export async function sendNoticesAgain(releaseId: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    const r = await sendReleaseNotices(actor, id(releaseId), { base: SITE_URL });
    refresh();
    return r;
  });
}

/** Invites one address to a list. `sent` is false when the invitation was saved but no email went out; the reason is not said (it may be that the address asked to be left alone). */
export async function invite(listId: string, email: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    const r = await inviteRecipient(actor, id(listId), address(email), { base: SITE_URL });
    refresh();
    return { sent: r.sent };
  });
}

/** Ends a Recipient's access; with `hideEverything` they see nothing from now on, otherwise they keep what they saw until now. */
export async function revokeAccess(recipientId: string, hideEverything: boolean) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    await revokeRecipient(actor, id(recipientId), { hideEverything: hideEverything === true });
    refresh();
  });
}

/** Hides everything from a Recipient whose access has ended. */
export async function hideEverything(recipientId: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    await hideRecipientView(actor, id(recipientId));
    refresh();
  });
}

/** Erases a Recipient's data from the Owner's lists. Cannot be undone. */
export async function eraseRecipient(recipientId: string) {
  return attempt(async () => {
    const actor = await currentActor();
    refuseInDemo(actor);
    const lists = await eraseRecipientData(actor, id(recipientId));
    refresh();
    return { lists };
  });
}
