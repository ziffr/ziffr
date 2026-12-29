"use client";
// The flows of the kits this Workspace accepted (spec 0005; GLOSSARY: Starter Kit, Kit Offer): what the repository's release
// job reported of each, and the file to import into n8n by hand. The server checks who asks again.
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { save } from "@/lib/save-file";
import { downloadKitFlow } from "./actions";
import { ConnectN8n } from "./connect-n8n";
import { FlowList, type Flow } from "./flow-list";
import { useRun } from "./use-run";

const RESULT = {
  installed: "Installed, switched off", updated: "Updated, switched off", unchanged: "Up to date",
  changed: "Skipped: changed in n8n, not overwritten", switched_on: "Skipped: switched on in n8n, not overwritten",
} as const;

type Accepted = Flow & { offerId: string; installed: { result: keyof typeof RESULT; version: string; reportedAt: string } | null };

/** Each accepted kit with its flows. */
export function AcceptedFlows({ kits }: { kits: { offerId: string; name: string; version: string; flows: Accepted[] }[] }) {
  const { pending, run } = useRun();
  const download = (flow: Accepted) => run(() => downloadKitFlow(flow.offerId, flow.file), undefined, (found) => save(found.file, found.text, "application/json"));
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">“Connect n8n” gives you the flow with Ziffr’s address filled in, switched off. For a flow that sends values it makes a new Feed and its key, which you put into a login in n8n; for a task or export flow, a Webhook. A release job of your repository can also install these flows, without a key; Download gives the flow as the Starter Kit brought it.</p>
      {kits.map((k) => (
        <div key={k.offerId} className="space-y-2">
          <p className="break-words text-sm font-medium">{k.name} <span className="fig font-normal text-muted-foreground">{k.version}</span></p>
          <FlowList flows={k.flows} extra={(f) => (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="min-w-0 text-xs">{f.installed ? `${RESULT[f.installed.result]} (version ${f.installed.version}, ${f.installed.reportedAt})` : "Nothing reported as installed."}</p>
              <Button variant="outline" className="max-sm:h-11" disabled={pending} onClick={() => download(f)} aria-label={`Download ${f.name}`}><Download aria-hidden /> Download</Button>
              <ConnectN8n offerId={f.offerId} file={f.file} name={f.name} />
            </div>
          )} />
        </div>
      ))}
    </div>
  );
}
