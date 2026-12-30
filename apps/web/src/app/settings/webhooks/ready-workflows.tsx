"use client";
// The ready-made n8n workflows where a Webhook is added (GLOSSARY: Automation Template, Webhook): per system its files
// to download and a link to its guide, and which of them have not yet been tried against a real account.
import { useTransition } from "react";
import { toast } from "sonner";
import { Download } from "lucide-react";
import type { WebhookWorkflow } from "@ziffr/core/webhook-workflows";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";
import { save } from "@/lib/save-file";
import { downloadWebhookWorkflow } from "@/app/webhook-workflow-actions";

/** The list of workflows, each with its downloads and guide. */
export function ReadyWorkflows({ workflows }: { workflows: WebhookWorkflow[] }) {
  const [pending, start] = useTransition();
  const download = (file: string) => start(async () => {
    try {
      const r = unwrap(await downloadWebhookWorkflow(file));
      save(r.fileName, r.workflow, "application/json");
    } catch (err) {
      toast.error("Not downloaded", { description: shown(err) });
    }
  });
  return (
    <SettingsSection title="Ready-made workflows for your n8n" description="Import the files into your own n8n and follow the guide: it says what to fill in and which events to tick.">
      <ul className="divide-y divide-border">
        {workflows.map((w) => (
          <li key={w.system} className="space-y-2 py-3 text-sm first:pt-0 last:pb-0">
            <div className="flex flex-wrap items-center gap-x-3">
              <span className="font-medium">{w.system}</span>
              {!w.tried && <span className="text-muted-foreground">Not yet tried against a real account</span>}
              <a href={w.guide} target="_blank" rel="noreferrer" aria-label={`Guide for ${w.system}`} className="ml-auto inline-flex min-h-11 min-w-11 items-center justify-end underline underline-offset-4">Guide</a>
            </div>
            <div className="flex flex-wrap gap-2">
              {w.files.map((f) => (
                <Button key={f.file} type="button" size="sm" variant="outline" className="max-md:h-11" disabled={pending} aria-label={`Download ${f.label} (${w.system})`} onClick={() => download(f.file)}><Download aria-hidden />{f.label}</Button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </SettingsSection>
  );
}
