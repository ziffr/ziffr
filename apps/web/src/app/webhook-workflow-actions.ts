"use server";
// The ready-made n8n workflows offered where a Webhook is added (GLOSSARY: Automation Template, Webhook): a thin call
// into the core (@ziffr/core/webhook-workflows), which checks who may and serves only its fixed files.
import { currentActor } from "@/lib/viewer";
import { attempt } from "@/lib/action-result";
import { SITE_URL } from "@/lib/sign-in";
import { webhookWorkflowFile } from "@ziffr/core/webhook-workflows";

/** One workflow file for the current person, with this Installation's own address in it. */
export async function downloadWebhookWorkflow(file: string) {
  // Without ZIFFR_SITE_URL the address would be this computer's: the file is then left for the person to fill in.
  const site = process.env.ZIFFR_SITE_URL || process.env.NODE_ENV !== "production" ? SITE_URL : null;
  return attempt(async () => webhookWorkflowFile(await currentActor(), String(file), site));
}
