// The Webhooks a Scheduled Export can tell (GLOSSARY: Webhook, Scheduled Export; spec 0132). Security: the core answers Owners
// and Admins only; the browser gets each one's id, name and ticked export events, never an address or a secret.
import type { Actor } from "@ziffr/core/actor";
import { listWebhooks } from "@ziffr/core/webhooks";
import type { WebhookChoice } from "./export-form";

/** The Workspace's Webhooks as the export form names them. */
export async function webhookChoices(actor: Actor): Promise<WebhookChoice[]> {
  return (await listWebhooks(actor)).map((w) => ({ id: w.id, name: w.name, ready: w.events.includes("export.ready"), failed: w.events.includes("export.failed") }));
}
