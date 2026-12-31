"use client";
// Personal Webhooks (GLOSSARY: Personal Webhook; spec 0037) in the workspace settings: the switch "People may add their
// own Webhooks" and the list of every Personal Webhook with whose it is, the masked address, its state, its last send
// and Remove. Owners and Admins only; the core checks again. What a Webhook sent is its person's: the log shows
// statuses and times, never the messages.
import { useTransition } from "react";
import { toast } from "sonner";
import type { PersonalWebhookAdminInfo } from "@ziffr/core/personal-webhooks";
import type { WebhookLogEntry } from "@ziffr/core/webhook-log";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useConfirm } from "@/components/confirm-dialog";
import { shown, unwrap } from "@/lib/action-error";
import { removePersonalWebhook, setPersonalWebhooksAllowed } from "@/app/personal-webhook-actions";
import { RelativeTime } from "@/components/relative-time";
import { eventsSummary } from "@/components/webhook-events";
import { Log, OFF, type Run } from "./webhooks";

/** The switch and the list of Personal Webhooks. */
export function PersonalWebhooks({ allowed, webhooks, logs }: { allowed: boolean; webhooks: Omit<PersonalWebhookAdminInfo, "ownerId">[]; logs: Record<string, WebhookLogEntry[]> }) {
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const run: Run = (f, ok) => start(async () => { try { await f(); if (ok) toast.success(ok); } catch (err) { toast.error("Not done", { description: shown(err) }); } });
  const toggle = async (on: boolean) => {
    if (!on && !(await confirm({ title: "Switch this off?", description: "Every Personal Webhook is paused: nothing is sent to them, and what happens in the meantime is not sent later.", confirmLabel: "Switch off" }))) return;
    run(async () => unwrap(await setPersonalWebhooksAllowed(on)), on ? "People may add their own Webhooks" : "Personal Webhooks are paused");
  };
  return (
    <SettingsSection
      title="Personal Webhooks"
      description="An address one person adds under Your Webhooks; it hears only what that person may see. It ends when they leave the Workspace."
    >
      <label className="flex min-h-11 items-start gap-3 text-sm">
        <Checkbox className="mt-0.5" checked={allowed} disabled={pending} onCheckedChange={(v) => toggle(v === true)} />
        <span><strong>People may add their own Webhooks</strong><span className="block text-muted-foreground">Off unless you switch it on. Off pauses every Personal Webhook and hides Add on their pages; on again resumes them. Both are in the Audit log.</span></span>
      </label>
      {!allowed && webhooks.length > 0 && <p role="status" className="text-sm text-destructive">Paused: the switch is off, so nothing is sent to the Personal Webhooks below.</p>}
      {webhooks.length === 0 ? <p className="text-sm text-muted-foreground">No Personal Webhooks yet.</p> : (
        <ul className="divide-y divide-border">
          {webhooks.map((w) => (
            <li key={w.id} className="space-y-2 py-4 text-sm first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="font-medium">{w.name}</span>
                <span>of {w.ownerName || "a person"}</span>
                <span className="font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">{w.address}</span>
                {!w.enabled && <span className="text-destructive">{OFF[w.disabledReason ?? "owner"]}</span>}
                <span className="text-muted-foreground">{w.lastSendAt ? <>last send <RelativeTime at={w.lastSendAt} /></> : "nothing sent yet"}</span>
                <Button size="sm" variant="outline" className="ml-auto" disabled={pending} aria-label={`Remove ${w.name} of ${w.ownerName || "a person"}`} onClick={async () => { if (await confirm({ title: `Remove the Webhook “${w.name}” of ${w.ownerName || "this person"}?`, description: "Nothing more is sent to it, and they are told that you removed it.", confirmLabel: "Remove Webhook" })) run(async () => unwrap(await removePersonalWebhook(w.id)), "Webhook removed"); }}>Remove</Button>
              </div>
              <p className="text-muted-foreground">{w.events.length ? <>Hears: {eventsSummary(w.events, true)}.</> : "Hears no events."}</p>
              <Log log={logs[w.id] ?? []} name={w.name} pending={pending} run={run} canResend={false} />
            </li>
          ))}
        </ul>
      )}
      {dialog}
    </SettingsSection>
  );
}
