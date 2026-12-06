// Test helper (WhatsApp connection): the webhook key and verify token of a Workspace's connection, which route tests
// in the app need and which only the core may read from the database.
import { db } from "../db";

/** The key in the webhook's address and the token Meta's verification must send, for a Workspace. */
export async function whatsAppWebhookKeys(workspaceId: string): Promise<{ key: string; verify: string }> {
  const { data } = await db().from("whatsapp_connections").select("webhook_key, verify_token").eq("workspace_id", workspaceId).single();
  return { key: data!.webhook_key as string, verify: data!.verify_token as string };
}
