"use server";
// Webhooks (spec 0034, GLOSSARY: Webhook): thin calls into the core (@ziffr/core/webhooks, webhook-log), which checks
// who may (Owners and Admins, never the demo or a trial) and judges every address. The secret leaves only here, once.
import { revalidatePath } from "next/cache";
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import * as hooks from "@ziffr/core/webhooks";
import * as log from "@ziffr/core/webhook-log";

/** Whole numbers only: anything else becomes a value the core refuses. */
const ids = (v: unknown): number[] | undefined => (Array.isArray(v) ? v.map((x) => (typeof x === "number" ? x : NaN)) : undefined);
/** The Workflow and Metric filter, only the parts that were given. */
const filter = (i: { onlyWorkflowIds?: unknown; onlyMetricIds?: unknown } | undefined) => ({
  ...(Array.isArray(i?.onlyWorkflowIds) ? { onlyWorkflowIds: ids(i.onlyWorkflowIds) } : {}),
  ...(Array.isArray(i?.onlyMetricIds) ? { onlyMetricIds: ids(i.onlyMetricIds) } : {}),
});

/** Makes a Webhook; returns its id and its secret, shown this once. */
export async function createWebhook(input: { name: string; url: string; events: string[]; onlyWorkflowIds?: number[]; onlyMetricIds?: number[] }) {
  return attempt(async () => {
    const r = await hooks.createWebhook(await currentActor(), { name: String(input?.name ?? ""), url: String(input?.url ?? ""), events: Array.isArray(input?.events) ? input.events.map(String) : [], ...filter(input) });
    revalidatePath("/connectors/going-out/webhooks");
    return r;
  });
}

/** Changes a Webhook's name, events or filter. */
export async function updateWebhook(id: string, change: { name?: string; events?: string[]; onlyWorkflowIds?: number[]; onlyMetricIds?: number[] }) {
  return attempt(async () => {
    await hooks.updateWebhook(await currentActor(), String(id), {
      ...(change?.name !== undefined ? { name: String(change.name) } : {}),
      ...(Array.isArray(change?.events) ? { events: change.events.map(String) } : {}),
      ...filter(change),
    });
    revalidatePath("/connectors/going-out/webhooks");
  });
}

/** Replaces a Webhook's secret; the new one is returned this once. */
export async function replaceWebhookSecret(id: string) {
  return attempt(async () => {
    const r = await hooks.replaceWebhookSecret(await currentActor(), String(id));
    revalidatePath("/connectors/going-out/webhooks");
    return r.secret;
  });
}

/** Switches a Webhook on or off. */
export async function setWebhookEnabled(id: string, enabled: boolean) {
  return attempt(async () => {
    await hooks.setWebhookEnabled(await currentActor(), String(id), enabled === true);
    revalidatePath("/connectors/going-out/webhooks");
  });
}

/** Deletes a Webhook. */
export async function deleteWebhook(id: string) {
  return attempt(async () => {
    await hooks.deleteWebhook(await currentActor(), String(id));
    revalidatePath("/connectors/going-out/webhooks");
  });
}

/** Sends a test event to a Webhook: a `ping`, or a made-up sample of one event. */
export async function sendTestWebhook(id: string, event?: string) {
  return attempt(async () => {
    await log.sendTestWebhook(await currentActor(), String(id), event === undefined ? undefined : String(event));
    revalidatePath("/connectors/going-out/webhooks");
  });
}

/** Sends a failed message again. */
export async function resendWebhookSend(sendId: string) {
  return attempt(async () => {
    await log.resendWebhookSend(await currentActor(), String(sendId));
    revalidatePath("/connectors/going-out/webhooks");
  });
}
