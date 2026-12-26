// The flows beside a Partner Kit as a person reads them before accepting (spec 0005; GLOSSARY: Partner Kit): each flow's name,
// the node types it uses and the web hosts it calls. Never its text.
import type { ReactNode } from "react";

/** One flow as ee/partner-kits describes it. */
export type Flow = { file: string; name: string; nodeTypes: string[]; hosts: string[]; dynamicHosts: boolean; runsCode: boolean; readsEnvironment: boolean; startsFromOutside: boolean; openWebhook: boolean };

/** The flows, one box each; `extra` adds what a page offers per flow. */
export function FlowList<F extends Flow>({ flows, extra }: { flows: F[]; extra?: (flow: F) => ReactNode }) {
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">These notes are automatic and cannot catch everything. Accept flows only from someone you trust, and read a flow before you switch it on.</p>
      <ul className="space-y-2">
        {flows.map((f) => (
          <li key={f.file} className="space-y-1 rounded-md border border-border p-3 text-sm">
            <p className="break-words font-medium">{f.name} <span className="text-xs font-normal text-muted-foreground">{f.file}</span></p>
            <p className="break-words text-xs text-muted-foreground">Node types: {f.nodeTypes.join(", ")}</p>
            <p className="break-words text-xs text-muted-foreground">Calls: {f.hosts.length ? f.hosts.join(", ") : "no web address written in the flow; its nodes may still send data through their own service"}{f.dynamicHosts ? ". Some addresses are filled in when it runs" : ""}</p>
            {f.readsEnvironment && <p className="text-xs font-medium text-destructive">Warning: may read your n8n server&rsquo;s environment variables or stored secrets, which can hold passwords and keys. It could send them elsewhere.</p>}
            {f.startsFromOutside && <p className="text-xs">Can be, or may be, started from outside through a web address that others can call.{f.openWebhook ? " Ziffr cannot see that it asks for authentication, so anyone who knows the address may be able to call it." : ""}</p>}
            {f.runsCode && <p className="text-xs">May run code (a code node, or a kind Ziffr does not know), so it may call other addresses.</p>}
            {extra?.(f)}
          </li>
        ))}
      </ul>
    </div>
  );
}
