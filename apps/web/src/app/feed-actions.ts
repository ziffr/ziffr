"use server";
// Feeds (spec 0012, GLOSSARY: Feed, Feed Key): thin calls into the core (@ziffr/core/feeds), which checks who may.
import { acceptFeedRunAddress, dismissFeedRunSuggestion, feedRuns, feedRunsOfMetric, replaceFeedRunSecret, runFeedNow, setFeedRunAddress } from "@ziffr/core/feed-run";
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import * as feeds from "@ziffr/core/feeds";
import * as feedSchedule from "@ziffr/core/feed-schedule";
import * as feedSetup from "@ziffr/core/feed-setup";

/** Creates a Feed (Owners and Admins), one that updates as State. */
export async function createFeed(name: string) {
  return attempt(async () => {
    const r = await feeds.createFeed(await currentActor(), String(name ?? ""), "state");
    revalidatePath("/connectors/coming-in/feeds");
    // The id lets the screen go straight on to making this Feed's key.
    return r.id;
  });
}

/** Renames a Feed (Owners and Admins). */
export async function renameFeed(feedId: string, name: string) {
  return attempt(async () => {
    await feeds.renameFeed(await currentActor(), String(feedId), String(name ?? ""));
    revalidatePath("/connectors/coming-in/feeds");
  });
}

/** Turns "Feed wins over other channels" on or off for a Feed (Owners and Admins). */
export async function setFeedWinsOverPeople(feedId: string, on: boolean) {
  return attempt(async () => {
    await feeds.setFeedWinsOverPeople(await currentActor(), String(feedId), on === true);
    revalidatePath("/connectors/coming-in/feeds");
  });
}

/** Sets how often a Feed's automation runs (Owners and Admins); the core checks the shape and who may. */
export async function setFeedSchedule(feedId: string, schedule: unknown, timeZone: string | null) {
  return attempt(async () => {
    await feedSchedule.setFeedSchedule(await currentActor(), String(feedId), { schedule, timeZone: timeZone === null ? null : String(timeZone) });
    revalidatePath("/connectors/coming-in/feeds");
  });
}

/** Deletes a Feed: its keys stop, its values stay (Owners and Admins). */
export async function deleteFeed(feedId: string) {
  return attempt(async () => {
    await feeds.deleteFeed(await currentActor(), String(feedId));
    revalidatePath("/connectors/coming-in/feeds");
  });
}

/** Creates a Feed Key; the secret is returned this once and never shown again. */
export async function createFeedKey(feedId: string, input: { name: string; expiresOn: string }) {
  return attempt(async () => {
    const r = await feeds.createFeedKey(await currentActor(), String(feedId), { name: String(input?.name ?? ""), expiresOn: String(input?.expiresOn ?? "") });
    revalidatePath("/connectors/coming-in/feeds");
    return r.secret;
  });
}

/** Revokes a Feed Key (Owners and Admins). */
export async function revokeFeedKey(keyId: number) {
  return attempt(async () => {
    await feeds.revokeFeedKey(await currentActor(), Number(keyId));
    revalidatePath("/connectors/coming-in/feeds");
  });
}

/** Makes a Feed a Submitter of a Metric (its owner and Editors). */
export async function addFeedToMetric(metricId: number, feedId: string) {
  return attempt(async () => {
    const joined = await feeds.addFeedToMetric(await currentActor(), Number(metricId), String(feedId));
    revalidatePath("/metrics/[slug]", "page");
    return joined;
  });
}

/** Sets or clears the figure a Feed brings in for a Metric (its owner and Editors); the core checks the text and who may. */
export async function setFeedFigure(metricId: number, feedId: string, figure: string) {
  return attempt(async () => feeds.setFeedFigure(await currentActor(), Number(metricId), String(feedId), String(figure ?? "")));
}

/** Stops a Feed submitting to a Metric (its owner and Editors). */
export async function removeFeedFromMetric(metricId: number, feedId: string) {
  return attempt(async () => {
    await feeds.removeFeedFromMetric(await currentActor(), Number(metricId), String(feedId));
    revalidatePath("/metrics/[slug]", "page");
  });
}

/** Makes a Feed with its Metrics, figures, schedule and key in one Save (Owners and Admins); the core checks everything first and returns the key's secret this once. */
export async function createFeedWithSetup(input: { name: string; metrics: { metricId: number; figure?: string | null }[]; schedule?: { schedule: unknown; timeZone: string | null } | null; key?: { name: string; expiresOn: string } | null }) {
  return attempt(async () => {
    // Rebuilt field by field: nothing from the browser goes to the core as it came.
    const r = await feedSetup.createFeedWithSetup(await currentActor(), {
      name: String(input?.name ?? ""),
      metrics: Array.isArray(input?.metrics) ? input.metrics.map((m) => ({ metricId: Number(m?.metricId), figure: m?.figure == null ? null : String(m.figure) })) : [],
      schedule: input?.schedule ? { schedule: input.schedule.schedule, timeZone: input.schedule.timeZone === null ? null : String(input.schedule.timeZone) } : null,
      key: input?.key ? { name: String(input.key.name ?? ""), expiresOn: String(input.key.expiresOn ?? "") } : null,
    });
    revalidatePath("/connectors/coming-in/feeds");
    revalidatePath("/metrics/[slug]", "page");
    return r;
  });
}

/** How Run now stands for one Feed (spec 0149); the core lets only Owners and Admins see the address. */
export async function feedRunState(feedId: string) {
  return attempt(async () => (await feedRuns(await currentActor(), [String(feedId)]))[String(feedId)]);
}

/** Runs the Feed's automation now. */
export async function runFeed(feedId: string) {
  return attempt(async () => runFeedNow(await currentActor(), String(feedId)));
}

/** Saves where the Feed's automation is called and runs it once as the test. */
export async function saveFeedRunAddress(feedId: string, address: string) {
  return attempt(async () => {
    const actor = await currentActor();
    await setFeedRunAddress(actor, String(feedId), String(address ?? ""));
    if (String(address ?? "").trim()) await runFeedNow(actor, String(feedId));
  });
}

/** The Feeds a Metric's Quick Look can run; empty for anyone but an Owner or Admin. */
export async function metricFeedRuns(slug: string) {
  return attempt(async () => feedRunsOfMetric(await currentActor(), String(slug ?? "")));
}

/** Accepts the address a Feed Key suggested, the one the person was shown (Owners and Admins). */
export async function acceptFeedRunSuggestion(feedId: string, seen: string) {
  return attempt(async () => acceptFeedRunAddress(await currentActor(), String(feedId), String(seen)));
}

/** Drops the suggested address (Owners and Admins). */
export async function dismissFeedSuggestion(feedId: string) {
  return attempt(async () => dismissFeedRunSuggestion(await currentActor(), String(feedId)));
}

/** "Replace the secret" of a Feed's run (Owners and Admins). */
export async function replaceFeedSecret(feedId: string) {
  return attempt(async () => replaceFeedRunSecret(await currentActor(), String(feedId)));
}
