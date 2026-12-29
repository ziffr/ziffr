// The flows beside a Starter Kit as a person reads them before accepting (spec 0005; GLOSSARY: Starter Kit): each flow's name,
// the node types it uses and where it reads from and sends to. Never its text.
import type { ReactNode } from "react";

/** One flow as the core describes it. */
export type Flow = { file: string; hash: string; name: string; nodeTypes: string[]; hosts: string[]; dynamicHosts: boolean; runsCode: boolean; readsEnvironment: boolean; startsFromOutside: boolean; openWebhook: boolean; report: { reads: string[]; sends: string[]; flags: { node: string; text: string }[]; needsPerson: boolean } };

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
            <p className="break-words text-xs text-muted-foreground">Calls: {f.hosts.length ? f.hosts.map((h) => (h === "replace-with-your-ziffr-address" ? "your Ziffr (filled in for you)" : h)).join(", ") : "no web address written in the flow; its nodes may still send data through their own service"}{f.dynamicHosts ? ". Some addresses are filled in when it runs" : ""}</p>
            <p className="break-words text-xs text-muted-foreground">Reads from: {f.report.reads.join(", ") || "no address seen in the flow"}</p>
            <p className="break-words text-xs text-muted-foreground">Sends to: {f.report.sends.join(", ") || "no address seen in the flow"}</p>
            {f.report.needsPerson ? (
              <div className="text-xs">
                <p className="font-medium">Check this before you accept the flow:</p>
                <ul className="list-disc pl-4">
                  {f.report.flags.map((x, i) => <li key={i} className="break-words">{x.node ? `“${x.node}” ` : "The flow "}{x.text}.</li>)}
                </ul>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Nothing was flagged. This reading cannot show what a service does with what it gets.</p>
            )}
            {f.readsEnvironment && <p className="text-xs font-medium text-destructive">Code or an expression in this flow could read your n8n server&rsquo;s environment variables or stored secrets, which can hold passwords and keys, and send them on.</p>}
            {f.startsFromOutside && <p className="text-xs">Can be, or may be, started from outside through a web address that others can call.{f.openWebhook ? " Ziffr cannot see that it asks for authentication, so anyone who knows the address may be able to call it." : ""}</p>}
            {f.runsCode && <p className="text-xs">Has code that is not from a Ziffr template, or a kind of node Ziffr does not know. It may call addresses other than the ones above.</p>}
            {extra?.(f)}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The flows a Starter Kit or a Kit Offer brings, above the button that accepts them: pressing it accepts them too. */
export function ComingFlows({ flows, accepting = "Adding the Starter Kit" }: { flows?: Flow[]; accepting?: string }) {
  if (!flows?.length) return null;
  return (
    <div className="space-y-1.5 break-words text-sm">
      <p className="text-muted-foreground">Comes with {flows.length === 1 ? "one flow" : `${flows.length} flows`} for n8n. {accepting} accepts {flows.length === 1 ? "it" : "them"}. A flow is installed switched off.</p>
      <FlowList flows={flows} />
    </div>
  );
}

/** What a person says yes to: each shown flow's file and hash. The server refuses when the flows it then fetches differ. */
export const flowsMark = (flows?: Flow[]) => flows?.map((f) => `${f.file}:${f.hash}`).join(" ") || undefined;
