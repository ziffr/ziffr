// The weekly active Workspaces (GLOSSARY: View Count, Usage): once a week, one `weekly_active_workspace` event for each
// Workspace whose dashboards, decks or Metrics were opened in the week before, as the retention number. It reads View
// Counts only (numbers per day, never who), and sends nothing unless the PostHog key and salt are set. Called by the
// daily usage rollup job; it acts only on Mondays (UTC) and each Workspace's event carries a fixed id for its week, so a
// second call the same day is counted once.
import { db } from "./db";
import { onceId, productAnalyticsOn, track } from "./analytics";

const DAY = 86_400_000;
const PAGE = 1000;
const MAX_PAGES = 200;

/** Sends the week's events when `now` is a Monday and analytics is on; returns how many Workspaces were reported. */
export async function sendWeeklyActiveWorkspaces(now = new Date(), env: Record<string, string | undefined> = process.env): Promise<number> {
  if (!env.ZIFFR_POSTHOG_KEY?.trim() || !env.ZIFFR_ANALYTICS_SALT?.trim() || now.getUTCDay() !== 1) return 0;
  if (env === process.env && !(await productAnalyticsOn())) return 0; // switched off on the Installation page
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - DAY);
  const start = new Date(end.getTime() - 6 * DAY);
  const [from, to] = [start.toISOString().slice(0, 10), end.toISOString().slice(0, 10)];
  const views = new Map<string, number>();
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await db().from("view_counts").select("workspace_id, n_app, n_link, n_api").gte("day", from).lte("day", to).order("workspace_id").order("day").order("subject_kind").order("subject_id").range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error("The week's views could not be counted.");
    for (const r of data ?? []) views.set(r.workspace_id as string, (views.get(r.workspace_id as string) ?? 0) + Number(r.n_app) + Number(r.n_link) + Number(r.n_api));
    if ((data ?? []).length < PAGE) break;
  }
  let sent = 0;
  for (const [workspaceId, n] of views) {
    if (n <= 0) continue;
    track({ personId: null, workspaceId }, "weekly_active_workspace", { views: n }, { uuid: onceId("weekly", workspaceId, from), env });
    sent++;
  }
  return sent;
}
