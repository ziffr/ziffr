"use client";
// The WhatsApp connection on the Connectors page (spec 0075; GLOSSARY: Connector). Owners and Admins bring their own Meta
// account: three values, a number where there are several, a PIN where the number needs one. The page says who pays, shows
// the checklist and the monthly cap, and disconnects. It gets the checklist only, never a secret; the three values typed
// here go to the server once and are not kept in the browser after it answers.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Check, Circle, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useConfirm } from "@/components/confirm-dialog";
import { connectWhatsApp, disconnectWhatsApp, setWhatsAppCap, setWhatsAppMarketingAllowed, whatsappTemplatesSubmitAgain, whatsappLinkStart, whatsappUnlink } from "@/app/connector-actions";
import type { WhatsAppStatus } from "@ziffr/core/whatsapp-connection";

type Needs = { needs: "waba" | "number" | "pin"; say: string; numbers?: { id: string; display: string }[] } | null;

/** One labelled field: 16 px text and a 44 px tap target on a phone. */
function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1">
      <span className="font-medium">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}

/** Connect, check and disconnect WhatsApp; set its monthly cap. */
export function WhatsAppPanel({ status, linked }: { status: WhatsAppStatus; linked: boolean }) {
  const [link, setLink] = useState<{ url: string; minutes: number } | null>(null);
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const [v, setV] = useState({ appId: "", appSecret: "", token: "", wabaId: "", phoneNumberId: "", pin: "" });
  const [needs, setNeeds] = useState<Needs>(null);
  const [cap, setCap] = useState(String(status.monthlyCap ?? 500));
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV((x) => ({ ...x, [k]: e.target.value }));
  const run = (f: () => Promise<unknown>, ok?: string) => start(async () => { try { await f(); if (ok) toast.success(ok); } catch (err) { toast.error("Not done", { description: shown(err) }); } });
  const connect = () => run(async () => {
    const r = unwrap(await connectWhatsApp(v));
    if (r.result === "needs") { setNeeds({ needs: r.needs, say: r.say, numbers: r.numbers }); return; }
    setNeeds(null);
    setV({ appId: "", appSecret: "", token: "", wabaId: "", phoneNumberId: "", pin: "" });
    toast.success("WhatsApp is connected", r.linksRemoved ? { description: r.say } : undefined);
  });
  const input = "min-h-11 md:min-h-9";
  return (
    <section aria-labelledby="whatsapp-h" className="stock mb-12 rounded-[var(--radius-card)] p-4 text-sm">
      {dialog}
      <h2 id="whatsapp-h" className="flex items-center gap-2 text-[length:var(--text-lg)]"><MessageCircle aria-hidden className="size-4" /> WhatsApp</h2>
      <p className="mt-2 text-muted-foreground">
        {status.costNotice}{" "}
        <a href={status.pricingUrl} target="_blank" rel="noreferrer" className="underline">Meta&apos;s prices</a>
      </p>
      {!status.connected && !status.canManage && <p className="mt-2 text-muted-foreground">Not connected: messages by WhatsApp are only recorded in the Outbox. An Owner or Admin can connect it.</p>}
      {status.connected && !status.canManage && <p className="mt-2">WhatsApp is connected for this Workspace.</p>}
      {status.connected && status.canManage && (
        <>
          <p className="mt-2">Connected{status.displayNumber ? <> with <span className="font-medium">{status.displayNumber}</span></> : null}. Messages by WhatsApp cost nothing here; they are charged by Meta.</p>
          <ul className="mt-3 grid gap-2" aria-label="WhatsApp checklist">
            {status.checklist.map((c) => (
              <li key={c.key} className="flex items-start gap-2">
                {c.state === "done" ? <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-[var(--success,currentColor)]" /> : <Circle aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
                <span><span className="font-medium">{c.label}</span>{c.state === "done" ? " (done)" : c.fix ? <span className="block text-muted-foreground">{c.fix}</span> : null}</span>
              </li>
            ))}
          </ul>
          {status.templates && (
            <div className="mt-4 grid gap-2" aria-label="WhatsApp message templates">
              <h3 className="font-medium">Message templates</h3>
              <ul className="grid gap-1">
                {status.templates.items.map((t) => (
                  <li key={t.kind}><span className="font-medium">{t.label}</span>: {t.state === "done" ? "approved" : t.state === "waiting" ? "waiting for Meta" : "needs attention"}{t.category ? <span className="text-muted-foreground"> ({t.category.toLowerCase()})</span> : null}{t.state === "todo" && <span className="block text-muted-foreground">{t.text}</span>}</li>
                ))}
              </ul>
              <label className="flex min-h-11 items-start gap-2 md:min-h-0">
                <Checkbox className="mt-1" checked={status.templates.allowMarketing} disabled={pending} onCheckedChange={(on) => run(async () => unwrap(await setWhatsAppMarketingAllowed(on === true)), on ? "Marketing templates are allowed" : "Marketing templates are not allowed")} />
                <span>Allow templates Meta classes as marketing<span className="block text-xs text-muted-foreground">They cost more per message. Off until you allow it.</span></span>
              </label>
              <div><Button variant="outline" disabled={pending} className="min-h-11 md:min-h-9" onClick={() => run(async () => unwrap(await whatsappTemplatesSubmitAgain()), "Templates submitted")}>Submit again</Button></div>
            </div>
          )}
          {status.paste && (
            <div className="mt-3 grid gap-1 rounded-[var(--radius-control)] border border-border p-3">
              <p>In the App Dashboard, under WhatsApp, Configuration, enter:</p>
              <p>Callback URL <code className="break-all rounded bg-[var(--muted)] px-1.5 py-0.5 select-all">{status.paste.address}</code></p>
              <p>Verify token <code className="break-all rounded bg-[var(--muted)] px-1.5 py-0.5 select-all">{status.paste.verifyToken}</code></p>
            </div>
          )}
          <form className="mt-4 grid gap-1" onSubmit={(e) => { e.preventDefault(); run(async () => unwrap(await setWhatsAppCap(Number(cap))), "The cap is saved"); }}>
            <label htmlFor="whatsapp-cap" className="font-medium">Messages a month at most</label>
            <div className="flex flex-wrap items-center gap-2">
              <Input id="whatsapp-cap" inputMode="numeric" pattern="[0-9]*" value={cap} onChange={(e) => setCap(e.target.value)} className={`${input} w-40`} />
              <Button type="submit" variant="outline" disabled={pending} className="min-h-11 md:min-h-9">Save the cap</Button>
            </div>
            <span className="text-xs text-muted-foreground">Every message counts, hints and confirmations too. At the cap messages wait.</span>
          </form>
          <div className="mt-4">
            <Button variant="outline" disabled={pending} className="min-h-11 md:min-h-9" onClick={async () => { if (await confirm({ title: "Disconnect WhatsApp?", description: "Ziffr forgets the app secret and the token and sends nothing by WhatsApp until it is connected again. People's links are kept only if the same number is connected again; another number means everyone links again.", confirmLabel: "Disconnect WhatsApp" })) run(async () => unwrap(await disconnectWhatsApp()), "WhatsApp is disconnected"); }}>Disconnect WhatsApp</Button>
          </div>
        </>
      )}
      {status.connected && (
        <div className="mt-4 border-t border-border pt-3">
          {linked ? (
            <p className="flex flex-wrap items-center gap-3">
              Your WhatsApp is connected: Ziffr messages for this workspace reach you there. To stop them, send STOP ALL in that chat.
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(async () => { unwrap(await whatsappUnlink()); }, "WhatsApp is disconnected")} className="min-h-11 md:min-h-8">Disconnect</Button>
            </p>
          ) : link ? (
            <p className="flex flex-wrap items-center gap-3">
              {/* A link the person opens themselves: a window opened after the round trip would be blocked. */}
              <a href={link.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-[var(--radius-control)] border border-input px-3 text-sm font-medium hover:bg-muted md:min-h-8">Open WhatsApp</a>
              <span className="text-muted-foreground">and send the message as it is within {link.minutes} minutes. Then reload this page.</span>
            </p>
          ) : (
            <p className="flex flex-wrap items-center gap-3">
              Get Ziffr messages for this workspace in WhatsApp.
              <Button size="sm" variant="outline" disabled={pending} onClick={() => run(async () => setLink(unwrap(await whatsappLinkStart())))} className="min-h-11 md:min-h-8">Connect WhatsApp</Button>
            </p>
          )}
        </div>
      )}
      {!status.connected && status.canManage && (
        status.available ? (
          <form className="mt-3 grid max-w-md gap-3" onSubmit={(e) => { e.preventDefault(); connect(); }} autoComplete="off">
            <p className="text-muted-foreground">Bring your own Meta account. Make an app with the WhatsApp use case and a system user with a token; the guide lists the steps.</p>
            <Field label="App ID"><Input required inputMode="numeric" value={v.appId} onChange={set("appId")} className={input} /></Field>
            <Field label="App secret" hint="Kept sealed for this Workspace. Ziffr never shows it again."><Input required type="password" autoComplete="off" value={v.appSecret} onChange={set("appSecret")} className={input} /></Field>
            <Field label="System user access token"><Input required type="password" autoComplete="off" value={v.token} onChange={set("token")} className={input} /></Field>
            {needs?.needs === "waba" && <Field label="WhatsApp Business Account ID" hint={needs.say}><Input required inputMode="numeric" value={v.wabaId} onChange={set("wabaId")} className={input} /></Field>}
            {needs?.needs === "number" && (
              <fieldset className="grid gap-2">
                <legend className="font-medium">Number to use</legend>
                <span className="text-xs text-muted-foreground">{needs.say}</span>
                <RadioGroup value={v.phoneNumberId} onValueChange={(id) => setV((x) => ({ ...x, phoneNumberId: String(id) }))}>
                  {(needs.numbers ?? []).map((n) => (
                    <label key={n.id} className="flex min-h-11 items-center gap-2"><RadioGroupItem value={n.id} /> {n.display || n.id}</label>
                  ))}
                </RadioGroup>
              </fieldset>
            )}
            {needs?.needs === "pin" && <Field label="Six-digit PIN" hint={needs.say}><Input required type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off" value={v.pin} onChange={set("pin")} className={input} /></Field>}
            <div><Button type="submit" disabled={pending} className="min-h-11 md:min-h-9">Connect WhatsApp</Button></div>
          </form>
        ) : (
          <p className="mt-2 text-muted-foreground">Not available yet: messages by WhatsApp are only recorded in the Outbox.</p>
        )
      )}
    </section>
  );
}
