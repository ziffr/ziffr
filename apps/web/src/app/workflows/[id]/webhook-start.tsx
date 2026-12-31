"use client";
// Which of the Workspace's Webhooks may start this Workflow (GLOSSARY: Webhook, Workflow; spec 0149). Shown to Owners
// and Admins only; the core (workflow-webhook-start.ts) decides again on every change.
import Link from "next/link";
import { useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { setWorkflowStartWebhooks } from "@/app/workflow-actions";
import { CopyButton } from "@/components/copy-button";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { shown, unwrap } from "@/lib/action-error";
import type { WorkflowStartChoices } from "@ziffr/core/workflow-webhook-start";

const never = () => () => {};

/** The switch, off until a Webhook is ticked, with what the caller sends once one is. */
export function WebhookStart({ workflowId, choices }: { workflowId: number; choices: WorkflowStartChoices }) {
  const [picked, setPicked] = useState(choices.picked);
  const [pending, start] = useTransition();
  const origin = useSyncExternalStore(never, () => window.location.origin, () => "");
  const body = JSON.stringify({ op: "start", workflow: workflowId });
  const change = (id: string, on: boolean) => {
    const was = picked;
    const next = on ? [...picked, id] : picked.filter((x) => x !== id);
    setPicked(next);
    start(async () => {
      try { unwrap(await setWorkflowStartWebhooks(workflowId, next)); toast.success("Saved"); }
      catch (err) { setPicked(was); toast.error("Not done", { description: shown(err) }); }
    });
  };
  return (
    <section aria-labelledby="webhook-start" className="space-y-2 border-t border-border pt-4">
      <h2 id="webhook-start" className="text-sm font-semibold">Start by a Webhook call</h2>
      <p className="text-xs text-muted-foreground">Another program can do what Run now does: send today&apos;s requests and reminders, at most once a day. Tick the Webhooks that may. It approves and records nothing.</p>
      {choices.webhooks.length === 0 ? (
        <p className="text-xs">This Workspace has no Webhook yet. <Link href="/settings/webhooks" className="inline-flex min-h-11 items-center underline">Add one in Settings</Link></p>
      ) : (
        <ul>
          {choices.webhooks.map((w) => (
            <li key={w.id}>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <NativeCheckbox checked={picked.includes(w.id)} disabled={pending} onChange={(e) => change(w.id, e.target.checked)} className="size-4 accent-[var(--foreground)]" />
                <span className="min-w-0 break-words">{w.name}{w.enabled ? "" : " (switched off)"}</span>
              </label>
              {picked.includes(w.id) && (
                <div className="mb-2 space-y-1 pl-6 text-xs">
                  <p className="break-all"><span className="text-muted-foreground">Send a signed request to </span><code>{`${origin}/api/webhooks/${w.id}/in`}</code></p>
                  <p className="break-all"><span className="text-muted-foreground">with </span><code>{body}</code></p>
                  <div className="flex flex-wrap gap-2">
                    <CopyButton text={`${origin}/api/webhooks/${w.id}/in`} label="Copy address" className="max-sm:min-h-11" />
                    <CopyButton text={body} label="Copy body" className="max-sm:min-h-11" />
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
