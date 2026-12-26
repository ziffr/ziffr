"use client";
// The Partner Library on screen (GLOSSARY: Partner Library, Partner Kit, Kit Code, Kit Offer): the code clients type, adding
// a Starter Kit file, offering a version to a client, and the offers made. The core checks each again.
import { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { PACK_LIMITS } from "@ziffr/core/pack";
import { useConfirm } from "@/components/confirm-dialog";
import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { addToLibrary, endConnection, makeKitCode, offerToClient, removeFromLibrary, stopKitCode, withdrawOffer } from "../actions";
import { useRun } from "../use-run";
import { FlowList, type Flow } from "../flow-list";

/** The most bytes the flows of a kit may have together, as the server holds them to. */
const FLOW_BYTES = 2 * 1024 * 1024;

type Kit = { id: string; name: string; versions: { id: string; version: string; added: string; flows: Flow[] }[] };
type Client = { id: string; name: string; added: string; offers: { id: string; name: string; version: string; state: "open" | "accepted" | "declined" | "withdrawn"; at: string }[] };

const STATE: Record<Client["offers"][number]["state"], string> = { open: "Waiting", accepted: "Accepted", declined: "Declined", withdrawn: "Withdrawn" };

/** This Workspace's Kit Code: shown only when asked for, so it is not on screen by chance. */
export function KitCode({ kept, working }: { kept: boolean; working: boolean }) {
  const { pending, run } = useRun();
  const { confirm, dialog } = useConfirm();
  const [code, setCode] = useState<string | null>(null);
  const stop = async () => {
    if (await confirm({ title: "Stop this Kit Code?", description: "Nobody can add you with it any more. Clients who added you stay.", confirmLabel: "Stop the code" })) run(stopKitCode, "Code stopped", () => setCode(null));
  };
  if (kept) {
    return (
      <div className="space-y-2 text-sm">
        {working ? <Button variant="outline" className="max-sm:h-11" disabled={pending} onClick={stop}>Stop this code</Button> : <p className="text-muted-foreground">No code is working.</p>}
        {dialog}
      </div>
    );
  }
  return (
    <div className="space-y-2 text-sm">
      <p className="text-muted-foreground">A client types this code under Developer to add you as a partner.</p>
      {code ? (
        <div className="flex flex-wrap items-center gap-2">
          <code className="fig min-w-0 break-all text-base">{code}</code>
          <CopyButton text={code} what="the Kit Code" className="max-sm:h-11" />
          <Button variant="outline" className="max-sm:h-11" disabled={pending} onClick={stop}>Stop this code</Button>
        </div>
      ) : (
        <Button variant="outline" className="max-sm:h-11" disabled={pending} onClick={() => run(makeKitCode, undefined, setCode)}>Show the code</Button>
      )}
      {dialog}
    </div>
  );
}

/** The kits with their versions, each offered to a client from here, and the button that adds a file. */
export function Kits({ kits, clients, kept }: { kits: Kit[]; clients: { id: string; name: string }[]; kept: boolean }) {
  const { pending, run } = useRun();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState("");
  const [flowFiles, setFlowFiles] = useState<File[]>([]);
  const flowInput = useRef<HTMLInputElement>(null);
  const add = async (file: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!file) return;
    if (file.size > PACK_LIMITS.bytes) return setProblem(`The file is too large: at most ${PACK_LIMITS.bytes.toLocaleString("en")} bytes.`);
    if (flowFiles.reduce((sum, f) => sum + f.size, 0) > FLOW_BYTES) return setProblem("The flows are too large: at most 2 MB together.");
    setProblem("");
    const text = await file.text();
    const flows = flowFiles.length ? Object.fromEntries(await Promise.all(flowFiles.map(async (f) => [f.name, await f.text()] as const))) : undefined;
    run(() => addToLibrary(text, flows), "Added to your library", () => { setFlowFiles([]); if (flowInput.current) flowInput.current.value = ""; });
  };
  return (
    <div className="space-y-3">
      {kits.length === 0 && <p className="text-sm text-muted-foreground">{kept ? "No Starter Kit." : "No Starter Kit yet. Add the file of one you exported."}</p>}
      <ul className="divide-y divide-border">
        {kits.map((k) => <KitRow key={k.id} kit={k} clients={kept ? [] : clients} />)}
      </ul>
      {!kept && (
        <>
          <input ref={input} type="file" accept=".json,application/json" className="hidden" onChange={(e) => add(e.target.files?.[0])} />
          <input ref={flowInput} type="file" accept=".json,application/json" multiple className="hidden" onChange={(e) => setFlowFiles([...(e.target.files ?? [])])} />
          <div className="flex flex-wrap gap-2">
            <Button className="max-sm:h-11" disabled={pending} onClick={() => input.current?.click()}><Upload aria-hidden /> Add a Starter Kit file</Button>
            <Button variant="outline" className="max-sm:h-11" disabled={pending} onClick={() => flowInput.current?.click()}>Choose its flows first</Button>
          </div>
          <p className="break-words text-xs text-muted-foreground">{flowFiles.length ? `Flows to add with the next file: ${flowFiles.map((f) => f.name).join(", ")}` : "A kit may bring n8n flows: JSON files without credentials. Choose them before the kit's file."}</p>
          {problem && <p role="alert" className="text-sm">{problem}</p>}
        </>
      )}
    </div>
  );
}

/** One kit: pick a version, offer it to a client, or remove it. */
function KitRow({ kit, clients }: { kit: Kit; clients: { id: string; name: string }[] }) {
  const { pending, run } = useRun();
  const { confirm, dialog } = useConfirm();
  const [versionId, setVersion] = useState("");
  const [clientId, setClient] = useState("");
  // The newest version unless one was picked that is still there.
  const chosen = kit.versions.find((v) => v.id === versionId) ?? kit.versions[0];
  const client = clients.find((c) => c.id === clientId);
  const remove = async () => {
    if (await confirm({ title: `Remove ${kit.name} ${chosen.version}?`, description: "It goes from your library. Offers you sent and what clients installed stay.", confirmLabel: "Remove version" })) run(() => removeFromLibrary(chosen.id), "Removed");
  };
  return (
    <li className="space-y-2 py-3 text-sm">
      <p className="break-words font-medium">{kit.name} <span className="text-xs font-normal text-muted-foreground">added {chosen.added}</span></p>
      <div className="flex flex-wrap items-center gap-2">
        <NativeSelect aria-label={`Version of ${kit.name}`} value={chosen.id} onChange={(e) => setVersion(e.target.value)} className="max-sm:h-11">
          {kit.versions.map((v) => <NativeSelectOption key={v.id} value={v.id}>{v.version}</NativeSelectOption>)}
        </NativeSelect>
        {clients.length > 0 && (
          <>
            <NativeSelect aria-label={`Client to offer ${kit.name} to`} value={client?.id ?? ""} onChange={(e) => setClient(e.target.value)} className="max-w-full max-sm:h-11">
              <NativeSelectOption value="">Choose a client</NativeSelectOption>
              {clients.map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.name}</NativeSelectOption>)}
            </NativeSelect>
            <Button className="max-sm:h-11" disabled={pending || !client} onClick={() => run(() => offerToClient(chosen.id, client!.id), `Offered to ${client!.name}`)}>Offer</Button>
          </>
        )}
        <Button variant="outline" className="max-sm:h-11" disabled={pending} onClick={remove} aria-label={`Remove ${kit.name} ${chosen.version}`}>Remove</Button>
      </div>
      {chosen.flows.length > 0 && <FlowList flows={chosen.flows} />}
      {dialog}
    </li>
  );
}

/** The clients connected to this Workspace and what became of each offer. */
export function Clients({ clients, kept }: { clients: Client[]; kept: boolean }) {
  const { pending, run } = useRun();
  const { confirm, dialog } = useConfirm();
  if (!clients.length) return <p className="text-sm text-muted-foreground">{kept ? "No clients." : "No client has added you yet. Give one your Kit Code."}</p>;
  const end = async (c: Client) => {
    if (await confirm({ title: `End the connection with ${c.name}?`, description: "Waiting offers go. What they installed stays with them.", confirmLabel: "End connection" })) run(() => endConnection(c.id), "Connection ended");
  };
  return (
    <>
      <ul className="divide-y divide-border">
        {clients.map((c) => (
          <li key={c.id} className="space-y-2 py-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="min-w-0 break-words font-medium">{c.name} <span className="text-xs font-normal text-muted-foreground">since {c.added}</span></p>
              <Button variant="outline" className="max-sm:h-11" disabled={pending} onClick={() => end(c)} aria-label={`End the connection with ${c.name}`}>End connection</Button>
            </div>
            {c.offers.length > 0 && (
              <ul className="space-y-1">
                {c.offers.map((o) => (
                  <li key={o.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 break-words">{o.name} <span className="fig">{o.version}</span> <span className="text-xs text-muted-foreground">{STATE[o.state]}, {o.at}</span></span>
                    {o.state === "open" && <Button variant="ghost" className="max-sm:h-11" disabled={pending} onClick={() => run(() => withdrawOffer(o.id), "Withdrawn")} aria-label={`Withdraw ${o.name} for ${c.name}`}>Withdraw</Button>}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {dialog}
    </>
  );
}
