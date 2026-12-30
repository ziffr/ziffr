import "server-only";
// Reads of the person looking that the shell, a page and its parts all ask for in one request (GLOSSARY: Dashboard).
// Each is read once per request (React cache: it lives for one render only, so nothing here crosses to another request
// or person) and is keyed by the Actor object, which currentActor() hands out once per request. They only share what the
// core's own functions already returned for that Actor; no visibility rule is decided here.
import { cache } from "react";
import type { Actor } from "@ziffr/core/actor";
import { chosenHomeId, switchableDashboards } from "@ziffr/core/home";
import { pinnedDashboards } from "@ziffr/core/pinned-dashboards";
import { waitingForYou } from "@ziffr/core/waiting-for-you";
import { scheduleAroundToday } from "@ziffr/core/schedule-now";
import { metricListMarks } from "@ziffr/core/metric-list-marks";
import { githubNotice } from "@ziffr/core/github-connect";
import { isDemo } from "@/lib/auth";

/** The dashboards the actor may open, theirs first. */
export const switchableDashboardsOnce = cache((actor: Actor) => switchableDashboards(actor));
/** The dashboard the actor chose as Main, or null (whether or not they may still open it). */
export const chosenHomeIdOnce = cache((actor: Actor) => chosenHomeId(actor));
/** The dashboards the actor pinned and may still open, with only id and name. */
export const pinnedDashboardsOnce = cache(async (actor: Actor) => pinnedDashboards(actor, await switchableDashboardsOnce(actor)));
/** What waits for the actor (the menu's count uses it; Home will use it in a follow-up). */
/** The actor's Schedule around today, read once for the request: the count above and the Metrics list's chips both use it. */
const scheduleOnce = cache((actor: Actor) => scheduleAroundToday(actor));
export const waitingForYouOnce = cache((actor: Actor) => waitingForYou(actor, new Date(), scheduleOnce));
/** The marks on the Metrics list's rows (Due, Late, open actions), sharing the request's one Schedule read. */
export const metricListMarksOnce = cache((actor: Actor) => metricListMarks(actor, new Date(), scheduleOnce));
/** The notice that a repository's numbers are on their way, or null (always in the demo); the core decides who is told. */
export const githubNoticeOnce = cache(async (actor: Actor) => {
  if (await isDemo()) return null;
  // A line of help must not take the page down with it.
  return githubNotice(actor).catch((e: unknown) => {
    console.error("The GitHub numbers notice could not be read.", e);
    return null;
  });
});
