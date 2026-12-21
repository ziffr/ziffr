// Connections → Going out → Webhooks (specs 0034, 0037, 0095; GLOSSARY: Webhook): addresses that get signed messages about
// what happens in the Workspace. Security: Owners and Admins only; the demo has none, and a Trial Workspace has fewer. The
// core checks again and returns the address masked and never a secret.
import { listWebhooks } from "@ziffr/core/webhooks";
import { listPersonalWebhooksForAdmin, personalWebhookLogForAdmin } from "@ziffr/core/personal-webhooks";
import { personalWebhooksAllowed } from "@ziffr/core/personal-webhook-state";
import { webhookLog, type WebhookLogEntry } from "@ziffr/core/webhook-log";
import { webhookRules } from "@ziffr/core/webhook-trial";
import { daysNow } from "@ziffr/core/keep-days";
import { Webhooks } from "@/app/settings/webhooks/webhooks";
import { PersonalWebhooks } from "@/app/settings/webhooks/personal-webhooks";
import { SubPage } from "../../rows";
import { goingOut } from "../data";

const note = (text: string) => (
  <SubPage tab="going-out">
    <p className="text-sm text-muted-foreground">{text}</p>
  </SubPage>
);

export default async function WebhooksSubPage() {
  const { actor, demo, admin } = await goingOut();
  if (demo) return note("The demo has no Webhooks: they send a Workspace's data to addresses outside Ziffr, and the demo is shared by everyone.");
  if (!admin) return note("Owners and Admins set up Webhooks. Ask one of them to connect a system.");
  // The same rules the core applies when a Webhook is added or sent: a trial has smaller limits, and none at all where the operator switched them off.
  const rules = await webhookRules(actor.workspaceId);
  if (!rules.allowed) return note(`${rules.why ?? "Webhooks are not available here."} Every other Workspace can have them.`);
  const hooks = await listWebhooks(actor);
  const logs: Record<string, WebhookLogEntry[]> = Object.fromEntries(await Promise.all(hooks.map(async (w) => [w.id, await webhookLog(actor, w.id)] as const)));
  const [allowed, personal] = await Promise.all([personalWebhooksAllowed(actor.workspaceId), listPersonalWebhooksForAdmin(actor)]);
  // Statuses and times only: what a Personal Webhook sent is its person's.
  const personalLogs: Record<string, WebhookLogEntry[]> = Object.fromEntries(await Promise.all(personal.map(async (w) => [w.id, await personalWebhookLogForAdmin(actor, w.id)] as const)));
  return (
    <SubPage tab="going-out" also={{ href: "/settings/your-webhooks", label: "Your Webhooks" }}>
      <Webhooks webhooks={hooks} logs={logs} limits={{ most: rules.maxWebhooks, days: await daysNow("ZIFFR_KEEP_WEBHOOK_LOG_DAYS"), perDay: rules.sendsPerDay, trial: rules.trial }} />
      <PersonalWebhooks allowed={allowed} webhooks={personal.map((w) => ({ ...w, ownerId: undefined }))} logs={personalLogs} />
    </SubPage>
  );
}
