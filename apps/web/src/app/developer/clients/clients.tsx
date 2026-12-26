"use client";
// Remote Clients on screen (GLOSSARY: Remote Client, Kit Offer, Server Section): offer a kit, ask for the state, open the
// client's Server Section, remove, and add one with its address and key. The core checks each again.
import { useState } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { addClientElsewhere, checkClientElsewhere, offerElsewhere, removeClientElsewhere } from "../actions";
import { useRun } from "../use-run";

type Client = { id: string; name: string; address: string; checked: string | null; problem: string | null; offers: { id: string; name: string; version: string; state: string; at: string }[] };
type Version = { id: string; label: string };

/** The clients on other Installations. */
export function RemoteClients({ clients, versions, kept }: { clients: Client[]; versions: Version[]; kept: boolean }) {
  if (!clients.length) return <p className="text-sm text-muted-foreground">None.</p>;
  return <ul className="divide-y divide-border">{clients.map((c) => <Row key={c.id} client={c} versions={versions} kept={kept} />)}</ul>;
}

function Row({ client, versions, kept }: { client: Client; versions: Version[]; kept: boolean }) {
  const { pending, run } = useRun();
  const { confirm, dialog } = useConfirm();
  const [picked, pick] = useState("");
  const version = versions.find((v) => v.id === picked);
  const remove = async () => {
    if (await confirm({ title: `Remove ${client.name}?`, description: "Its address and key go from your Workspace. Offers you sent stay with the client, who can revoke the key there.", confirmLabel: "Remove client" })) run(() => removeClientElsewhere(client.id), "Client removed");
  };
  return (
    <li className="space-y-2 py-3 text-sm">
      <p className="break-words font-medium">{client.name}</p>
      <p className="break-all text-xs text-muted-foreground">{client.address}{client.checked && `. Last asked ${client.checked}.`}</p>
      {client.problem && <p role="status">{client.problem}</p>}
      {client.offers.length > 0 && (
        <ul className="space-y-1">
          {client.offers.map((o) => (
            <li key={o.id} className="break-words">{o.name} <span className="fig">{o.version}</span> <span className="text-xs text-muted-foreground">{o.state}, {o.at}</span></li>
          ))}
        </ul>
      )}
      {!kept && versions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <NativeSelect aria-label={`Starter Kit to offer ${client.name}`} value={version?.id ?? ""} onChange={(e) => pick(e.target.value)} className="max-w-full max-sm:h-11">
            <NativeSelectOption value="">Choose a Starter Kit</NativeSelectOption>
            {versions.map((v) => <NativeSelectOption key={v.id} value={v.id}>{v.label}</NativeSelectOption>)}
          </NativeSelect>
          <Button className="max-sm:h-11" disabled={pending || !version} onClick={() => run(() => offerElsewhere(version!.id, client.id), `Offered to ${client.name}`)}>Offer</Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {!kept && (
          <>
            <Button variant="outline" className="max-sm:h-11" disabled={pending} onClick={() => run(() => checkClientElsewhere(client.id))} aria-label={`Ask ${client.name} for the state`}>Ask for the state</Button>
            <a href={`${client.address}/server`} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", className: "max-sm:h-11" })} aria-label={`Open the Server section of ${client.name}`}>Server section</a>
          </>
        )}
        <Button variant="outline" className="max-sm:h-11" disabled={pending} onClick={remove} aria-label={`Remove ${client.name}`}>Remove</Button>
      </div>
      {dialog}
    </li>
  );
}

/** The form for a client on another Installation: its name, address and the key it gave. */
export function AddClient() {
  const { pending, run } = useRun();
  const empty = { name: "", address: "", key: "" };
  const [form, setForm] = useState(empty);
  const field = (id: keyof typeof empty, label: string, more: React.ComponentProps<typeof Input>) => (
    <div className="space-y-1">
      <label htmlFor={`client-${id}`} className="block text-sm font-medium">{label}</label>
      <Input id={`client-${id}`} value={form[id]} onChange={(e) => setForm({ ...form, [id]: e.target.value })} autoComplete="off" spellCheck={false} className="max-sm:h-11" {...more} />
    </div>
  );
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => addClientElsewhere(form), "Client added", () => setForm(empty)); }}>
      <p className="text-sm text-muted-foreground">Ask the client to make an Access Key on their Ziffr (Settings, Access Keys) with only the permission to offer Starter Kits (<span className="fig">kits:offer</span>). With it you can offer kits and see what became of your offers, nothing else. They end it by revoking the key.</p>
      {field("name", "Name of the client", { maxLength: 80 })}
      {field("address", "Address of their Ziffr", { type: "url", inputMode: "url", placeholder: "https://numbers.example.com", maxLength: 300 })}
      {field("key", "Their Access Key", { type: "password", maxLength: 200 })}
      <Button type="submit" className="max-sm:h-11" disabled={pending || !form.name.trim() || !form.address.trim() || !form.key.trim()}>Add client</Button>
      <p className="text-xs text-muted-foreground">To open their Server section you sign in on their Ziffr with your own account. They have to invite you there as an Owner or Admin, you need a second factor, and it exists only on a server that Ziffr manages.</p>
    </form>
  );
}
