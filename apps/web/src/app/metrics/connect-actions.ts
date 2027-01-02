"use server";
// What the last step of New metric and "Connect it" show (spec 0150; GLOSSARY: Metric, Feed, Spreadsheet Source). The id
// comes from the browser: metricConnection decides who may connect it, and nothing else is read before it answers.
// Everything sent back is about this one Metric; the parts for Feeds only go to Owners and Admins; never a key.
import { getMetrics } from "@ziffr/core/workspace-data";
import type { NumberStyle } from "@ziffr/core/number-style";
import { feedSendableMetrics } from "@ziffr/core/send-values-options";
import { feedTemplates, makeTemplates } from "@ziffr/core/feed-template-download";
import { metricConnection, type MetricConnection } from "@ziffr/core/metric-connect";
import { sheetConnectState, type SheetConnectState } from "@ziffr/core/sheet-connect";
import { trialEnded } from "@ziffr/core/trials";
import { workspaceClock } from "@ziffr/core/workspace-clock";
import type { SendSetup } from "@/app/settings/feeds/send-values";
import { getNumberStyle } from "@/lib/data";
import { AUTOMATION_URL, N8N_REACHES_ZIFFR } from "@/lib/automation";
import { SITE_URL } from "@/lib/sign-in";
import { currentActor } from "@/lib/viewer";

/** All one connection step needs. */
export type ConnectData = {
  connection: MetricConnection;
  workspaceId: string;
  zone: string;
  automationUrl: string | null;
  /** How this person writes numbers. */
  numberStyle: NumberStyle;
  /** Owners and Admins only: what the Feed forms and the code to send values need. */
  send: SendSetup | null;
  /** Owners and Admins only: the Google Sheet set-up, with this Metric ticked. */
  sheet: SheetConnectState | null;
};

/** The connection step of one Metric, or null when this person may connect nothing to it. */
export async function connectData(metricId: number): Promise<ConnectData | null> {
  const actor = await currentActor();
  const connection = await metricConnection(actor, Number(metricId));
  if (!connection || await trialEnded(actor.workspaceId)) return null;
  const base = { connection, workspaceId: actor.workspaceId, numberStyle: await getNumberStyle() };
  // n8n's address is for those who make Feeds, so nobody else's browser gets it.
  if (!connection.mayMakeFeeds) return { ...base, automationUrl: null, zone: "UTC", send: null, sheet: null };
  const [clock, sendable, state] = await Promise.all([
    workspaceClock(actor),
    feedSendableMetrics(actor),
    sheetConnectState(actor, "google").catch(() => null),
  ]);
  // It takes values from a program once a Feed is added, so it is offered before that too.
  let mine = sendable.find((m) => m.id === connection.id);
  if (!mine) {
    const m = (await getMetrics(actor.workspaceId)).find((x) => x.id === connection.id);
    if (m) mine = { id: connection.id, slug: connection.slug, name: connection.name, period: m.period };
  }
  // The other numbers a Google Sheet already sends stay ticked, so that a new file does not drop them.
  const numbers = state?.numbers.map((n) => (n.id === connection.id ? { ...n, ticked: true } : n));
  return {
    ...base,
    automationUrl: AUTOMATION_URL,
    zone: clock.timeZone,
    send: { address: SITE_URL, automationAddress: N8N_REACHES_ZIFFR, metrics: mine ? [mine] : [], templates: feedTemplates(), makeTemplates: makeTemplates() },
    sheet: state && numbers?.some((n) => n.id === connection.id) ? { ...state, numbers } : null,
  };
}
