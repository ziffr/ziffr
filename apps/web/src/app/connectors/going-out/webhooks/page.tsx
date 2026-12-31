// Connections → Going out → Webhooks (specs 0034, 0037, 0095; GLOSSARY: Webhook, Personal Webhook): addresses that get
// signed messages about what happens in the Workspace. Adding one asks whom it is for. Security: the Workspace's
// Webhooks and everyone's Personal ones are read and shown for Owners and Admins only; a Member gets the way to add and
// find their own and nothing about the Workspace's; a Guest and the demo have none. The core checks again and returns
// the address masked and never a secret.
import { listWebhooks, webhookSendsToday, WEBHOOK_FILTER_MAX } from "@ziffr/core/webhooks";
import { newMetricWorkflows } from "@ziffr/core/new-metric-settings";
import { listOwnPersonalWebhooks, listPersonalWebhooksForAdmin, personalWebhookLogForAdmin } from "@ziffr/core/personal-webhooks";
import { personalWebhooksAllowed } from "@ziffr/core/personal-webhook-state";
import { webhookLog, type WebhookLogEntry } from "@ziffr/core/webhook-log";
import { webhookRules } from "@ziffr/core/webhook-trial";
import { daysNow } from "@ziffr/core/keep-days";
import { PERSONAL_WEBHOOKS_PER_PERSON } from "@ziffr/core/webhook-limits";
import { PERSONAL_WEBHOOK_PICKED_METRICS_MAX } from "@ziffr/core/personal-webhook-hearing";
import { webhookWorkflows } from "@ziffr/core/webhook-workflows";
import { getMetrics, getNumberStyle } from "@/lib/data";
import { Webhooks } from "@/app/settings/webhooks/webhooks";
import { PersonalWebhooks } from "@/app/settings/webhooks/personal-webhooks";
import { NewWebhook } from "@/app/settings/webhooks/new-webhook";
import { ReadyWorkflows } from "@/app/settings/webhooks/ready-workflows";
import { pickableMetrics } from "@/app/settings/your-webhooks/pickable-metrics";
import { count, Row, Rows, SubPage } from "../../rows";
import { goingOut } from "../data";

const note = (text: string) => (
  <SubPage tab="going-out">
    <p className="text-sm text-muted-foreground">{text}</p>
  </SubPage>
);

export default async function WebhooksSubPage() {
  const { actor, demo, admin } = await goingOut();
  if (demo) return note("The demo has no Webhooks: they send a Workspace's data to addresses outside Ziffr, and the demo is shared by everyone.");
  if (!admin && actor.role !== "member") return note("Owners and Admins set up Webhooks. Ask one of them to connect a system.");
  // The same rules the core applies when a Webhook is added or sent: a trial has smaller limits, and none at all where the operator switched them off.
  const rules = await webhookRules(actor.workspaceId);
  if (!rules.allowed) return note(`${rules.why ?? "Webhooks are not available here."} Every other Workspace can have them.`);
  const [own, { metrics, names }, workflows, all] = await Promise.all([listOwnPersonalWebhooks(actor), pickableMetrics(), admin ? newMetricWorkflows(actor) : [], admin ? getMetrics() : []]);
  // Security: only Owners and Admins get the filter's choices; Metrics are named only where this person sees them.
  const options = admin ? { workflows, metrics: [...names].sort((a, b) => a.name.localeCompare(b.name)), max: WEBHOOK_FILTER_MAX } : undefined;
  const onlyMeWhyNot = !own.allowed
    ? (admin ? "Your Workspace does not allow personal Webhooks yet." : "Your Workspace does not allow personal Webhooks; ask an Owner or Admin.")
    : own.webhooks.length >= PERSONAL_WEBHOOKS_PER_PERSON ? `You already have ${PERSONAL_WEBHOOKS_PER_PERSON} of your own, the most you may.` : null;
  const add = (workspaceWhyNot: string | null) => (
    <NewWebhook workspaceWhyNot={workspaceWhyNot} onlyMeWhyNot={onlyMeWhyNot} canAllow={admin && !own.allowed} metrics={metrics} maxMetrics={PERSONAL_WEBHOOK_PICKED_METRICS_MAX} options={options} />
  );
  const yours = own.allowed && (
    <Rows>
      <Row href="/settings/your-webhooks" title="Your Webhooks" status={own.webhooks.length ? `${count(own.webhooks.length, "Webhook")} of your own` : "None of your own yet"} />
    </Rows>
  );
  if (!admin) {
    return (
      <SubPage tab="going-out">
        {add("Only Owners and Admins add one for the whole Workspace.")}
        {yours}
        <ReadyWorkflows workflows={webhookWorkflows(false)} />
      </SubPage>
    );
  }
  // A filtered Metric or Workflow that has been deleted is left out, or the core would refuse the whole choice on saving.
  const hooks = (await listWebhooks(actor)).map((w) => ({
    ...w,
    onlyMetricIds: w.onlyMetricIds.filter((id) => all.some((m) => m.id === id)),
    onlyWorkflowIds: workflows.length ? w.onlyWorkflowIds.filter((id) => workflows.some((f) => f.id === id)) : w.onlyWorkflowIds,
  }));
  const logs: Record<string, WebhookLogEntry[]> = Object.fromEntries(await Promise.all(hooks.map(async (w) => [w.id, await webhookLog(actor, w.id)] as const)));
  const [allowed, personal, sentToday] = await Promise.all([personalWebhooksAllowed(actor.workspaceId), listPersonalWebhooksForAdmin(actor), webhookSendsToday(actor)]);
  // Statuses and times only: what a Personal Webhook sent is its person's.
  const personalLogs: Record<string, WebhookLogEntry[]> = Object.fromEntries(await Promise.all(personal.map(async (w) => [w.id, await personalWebhookLogForAdmin(actor, w.id)] as const)));
  return (
    <SubPage tab="going-out">
      <Webhooks options={options} webhooks={hooks} logs={logs} limits={{ most: rules.maxWebhooks, days: await daysNow("ZIFFR_KEEP_WEBHOOK_LOG_DAYS"), numberStyle: await getNumberStyle(), perDay: rules.sendsPerDay, sentToday, trial: rules.trial }} />
      {add(hooks.length < rules.maxWebhooks ? null : `This Workspace has ${rules.maxWebhooks} Webhooks, the most it may.`)}
      {yours}
      <ReadyWorkflows workflows={webhookWorkflows(true)} />
      <PersonalWebhooks allowed={allowed} webhooks={personal.map((w) => ({ ...w, ownerId: undefined }))} logs={personalLogs} />
    </SubPage>
  );
}
