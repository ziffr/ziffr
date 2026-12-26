"use client";
// The flows of the kits this Workspace accepted (spec 0005; GLOSSARY: Partner Kit, Kit Offer): what the repository's release
// job reported of each, and the file to import into n8n by hand. The server checks who asks again.
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadKitFlow } from "./actions";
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
  const download = (flow: Accepted) => run(() => downloadKitFlow(flow.offerId, flow.file), undefined, (found) => {
    const url = URL.createObjectURL(new Blob([found.text], { type: "application/json" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: found.file });
    link.click();
    URL.revokeObjectURL(url);
  });
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">A release job of your repository installs these into your n8n, switched off. You can also download a file and import it in n8n yourself. You add the credentials in n8n.</p>
      {kits.map((k) => (
        <div key={k.offerId} className="space-y-2">
          <p className="break-words text-sm font-medium">{k.name} <span className="fig font-normal text-muted-foreground">{k.version}</span></p>
          <FlowList flows={k.flows} extra={(f) => (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="min-w-0 text-xs">{f.installed ? `${RESULT[f.installed.result]} (version ${f.installed.version}, ${f.installed.reportedAt})` : "Nothing reported as installed."}</p>
              <Button variant="outline" className="max-sm:h-11" disabled={pending} onClick={() => download(f)} aria-label={`Download ${f.name}`}><Download aria-hidden /> Download</Button>
            </div>
          )} />
        </div>
      ))}
    </div>
  );
}
