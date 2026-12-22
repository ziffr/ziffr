import "server-only";
// Data of the current Workspace (GLOSSARY: Metric, Observation, Action). The loaders live in the core
// (@ziffr/core/workspace-data) and take the workspace; these pass in the one the person is working in. The ones a
// page and its layout often both call read once per request (React cache; it does not cache outside a render).
import { workspaceToday } from "@ziffr/core/workspace-clock";
import { cache } from "react";
import { currentActor, currentWorkspaceId } from "./viewer";
import * as data from "@ziffr/core/workspace-data";
import { peopleIn } from "@ziffr/core/submissions";
import { allSeriesFor, forecastsFor, metricSeriesFor, peopleFor } from "@ziffr/core/access";
import { yearStartOf } from "@ziffr/core/fiscal-year";
import { attainmentMethodOf, numberStyleOf } from "@ziffr/core/workspace-settings";
import type { Profile } from "@ziffr/core/types";

/** The people of a Workspace, members then Contacts; it lives in the core (see peopleIn there). */
export const getPeopleIn = peopleIn;

/** The people of the current Workspace the person may be shown (the core's peopleFor): members, then Contacts
 * (flagged); for a Guest only themselves. Pickers for sharing or asking leave the
 * Contacts out: they have no login and only submit values. */
export const getProfiles = cache(async (): Promise<Profile[]> => {
  return peopleFor(await currentActor());
});

/** The people of the current workspace by id. */
export async function getProfileMap() {
  return Object.fromEntries((await getProfiles()).map((p) => [p.id, p])) as Record<string, Profile>;
}

/** The month the current workspace's year starts in (GLOSSARY: Fiscal Year): pass it to every period name and Comparison. */
export const getYearStart = cache(async () => yearStartOf(await currentWorkspaceId()));

/** How the current workspace writes numbers (GLOSSARY: Number Style): pass it to everything that reads or writes one. */
export const getNumberStyle = cache(async () => numberStyleOf(await currentWorkspaceId()));

/** How the current workspace computes Attainment for Metrics without a method of their own (GLOSSARY: Attainment). */
export const getAttainmentMethod = cache(async () => attainmentMethodOf(await currentWorkspaceId()));

/** The current workspace's Metrics. */
export const getMetrics = cache(async () => data.getOrdinaryMetrics(await currentWorkspaceId()));
/** The last values of one Metric of the current workspace, oldest first. */
// A Guest is not shown the values of a period waiting for approval or rejected (AGENTS.md rule 3).
// uncached: arguments differ per call
export const getLastValues = async (metricId: number, n: number) => data.getLastValues(await currentWorkspaceId(), metricId, n, { forGuest: (await currentActor()).role === "guest" });
/** The current workspace's Metrics and series as this person reads them (a Total is worked out for what they see);
 * with `points`, only each series' last periods. */
export const getAllSeries = (opts?: { points?: number }) => allSeries(opts?.points ?? 0);
const allSeries = cache(async (points: number) => allSeriesFor(await currentActor(), points ? { points } : {}));
/** The forecasts given for one Metric, only for someone who sees it. */
export const getForecasts = cache(async (slug: string) => forecastsFor(await currentActor(), slug));

/** The current workspace's Metrics, with series only for this one and what it is computed from (the core's metricSeriesFor). */
export const getMetricSeries = cache(async (slug: string) => metricSeriesFor(await currentActor(), slug));
/** Target Series and Projections of the current workspace. */
// uncached: arguments differ per call
export const getSeriesValues = async (metricIds: number[]) => data.getSeriesValues(await currentWorkspaceId(), metricIds);
/** Today's date in the current workspace's time zone. */
export const getToday = cache(async () => workspaceToday(await currentWorkspaceId()));
/** Breakdowns of the current workspace. */
// uncached: arguments differ per call
export const getBreakdowns = async (metricIds: number[]) => data.getBreakdowns(await currentWorkspaceId(), metricIds);


/** A Metric's forecasts as rows for its list of values (GLOSSARY: Forecast): asked for by name. */
export const getForecastRows = cache(async (metricId: number) => data.getForecastRows(await currentWorkspaceId(), metricId));
