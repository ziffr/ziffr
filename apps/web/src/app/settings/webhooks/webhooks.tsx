"use client";
// Webhooks (GLOSSARY: Webhook) in the workspace settings (spec 0034): each Webhook with its masked address, its events,
// a test button, its log with Send again, switch off, a new secret and a form to add one. A secret is shown once, here,
// and never read back. Owners and Admins only; the core checks again.
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { formatNumber } from "@ziffr/core/format";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { WebhookInfo } from "@ziffr/core/webhooks";
import type { WebhookLogEntry } from "@ziffr/core/webhook-log";
import { SettingsSection } from "@/components/page-templates";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useConfirm } from "@/components/confirm-dialog";
import { CopyButton } from "@/components/copy-button";
import { shown, unwrap } from "@/lib/action-error";
import { createWebhook, deleteWebhook, replaceWebhookSecret, resendWebhookSend, sendTestWebhook, setWebhookEnabled, updateWebhook } from "@/app/webhook-actions";

/** The events a Webhook may choose, in words (the same list as the core's WEBHOOK_EVENTS). */
export const EVENTS: { id: string; label: string }[] = [
  { id: "action.created", label: "A task or question is given" },
  { id: "action.updated", label: "A task or question changes" },
  { id: "action.answered", label: "A question is answered" },
  { id: "action.done", label: "A task is done or closed" },
  { id: "value.recorded", label: "A value is recorded" },
  { id: "value.unusual", label: "A value is unusual" },
  { id: "alert.fired", label: "A Tell step fires" },
  { id: "export.ready", label: "An export is ready (choose this Webhook on the Scheduled Export)" },
  { id: "export.failed", label: "An export failed (choose this Webhook on the Scheduled Export)" },
];

const STATE: Record<string, string> = { queued: "waiting", sending: "sending", retrying: "will try again", delivered: "delivered", failed: "failed", dropped: "not sent" };
const FAILURE: Record<string, string> = { timeout: "no answer in time", network: "could not connect", refused: "address refused", too_big: "message too big", status: "the address refused it", gone: "the address is gone (410)", key: "secret missing", offer_outside: "Not sent: the Offer of this Metric does not allow sending it outside the Workspace members" };
export const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });
export const OFF: Record<string, string> = { owner: "switched off", failing: "switched off because it kept failing", gone: "switched off because its address is gone" };

export type Run = (f: () => Promise<unknown>, ok?: string) => void;

/** The workspace's Webhooks and a form to add one. */
export function Webhooks({ webhooks, logs, limits }: { webhooks: WebhookInfo[]; logs: Record<string, WebhookLogEntry[]>; limits: { most: number; days: number; perDay: number; trial: boolean; numberStyle: NumberStyle } }) {
  const [pending, start] = useTransition();
  const [secret, setSecret] = useState<{ name: string; value: string } | null>(null);
  const run: Run = (f, ok) => start(async () => { try { await f(); if (ok) toast.success(ok); } catch (err) { toast.error("Not done", { description: shown(err) }); } });
  return (
    <>
      <SettingsSection
        title="Workspace Webhooks"
        description={<>An address outside Ziffr that gets a signed message when something happens here. Up to {limits.most} Webhooks and {formatNumber(limits.perDay, 0, limits.numberStyle)} messages a day.{limits.trial && " In a trial the address has to be public."}</>}
      >
        <Alert role="note">
          <AlertDescription>Messages leave Ziffr in clear text over TLS, opened for sending: Workspace Keys seal data in the database, not on its way out, and the receiving system keeps what it gets as it sees fit. This is not end-to-end encryption. A message holds only what everyone in the Workspace may see; other things reach it with their words left out.</AlertDescription>
        </Alert>
        {secret && (
          <Alert role="status">
            <AlertDescription className="space-y-2">
              <p>The secret of <strong>{secret.name}</strong>. Copy it now; it is not shown again. The receiver uses it to check each message&rsquo;s signature.</p>
              <Input readOnly value={secret.value} onFocus={(e) => e.target.select()} aria-label="Webhook secret" className="max-w-xl font-mono" />
              <Button size="sm" variant="outline" type="button" onClick={() => setSecret(null)}>I have copied it</Button>
            </AlertDescription>
          </Alert>
        )}
        {webhooks.length === 0 && <p className="text-sm text-muted-foreground">No Webhooks yet.</p>}
        <ul className="divide-y divide-border">
          {webhooks.map((w) => <WebhookRow key={w.id} hook={w} log={logs[w.id] ?? []} pending={pending} run={run} onSecret={(value) => setSecret({ name: w.name, value })} />)}
        </ul>
      </SettingsSection>
    </>
  );
}

/** The events a Webhook may take, as ticks; also used by Your Webhooks. */
export function Events({ chosen, onChange, disabled, list = EVENTS }: { chosen: string[]; onChange: (events: string[]) => void; disabled?: boolean; list?: { id: string; label: string }[] }) {
  return (
    <FieldSet className="gap-0" disabled={disabled}>
      <FieldLegend variant="label">Events it gets</FieldLegend>
      {list.map((e) => (
        <label key={e.id} className="flex min-h-11 items-center gap-2 text-sm md:min-h-8">
          <Checkbox checked={chosen.includes(e.id)} onCheckedChange={(v) => onChange(v ? [...chosen, e.id] : chosen.filter((x) => x !== e.id))} />
          {e.label}
        </label>
      ))}
    </FieldSet>
  );
}

/** The form for a Webhook of the whole Workspace (Owners and Admins); `whom` is the choice it was picked with. */
export function WorkspaceAddForm({ whom, pending, run, onSecret }: { whom: React.ReactNode; pending: boolean; run: Run; onSecret: (s: { name: string; value: string }) => void }) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<string[]>(["action.created", "action.done"]);
  return (
    <form onSubmit={(e) => { e.preventDefault(); run(async () => { const made = unwrap(await createWebhook({ name, url, events })); onSecret({ name, value: made.secret }); setName(""); setUrl(""); }, "Webhook added"); }}>
      <SettingsSection title="New Webhook" footer={<Button type="submit" disabled={pending || !name.trim() || !url.trim()}>Add Webhook</Button>}>
        {whom}
        <Field>
          <FieldLabel htmlFor="new-webhook-name">Name</FieldLabel>
          <Input id="new-webhook-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Microsoft To Do" maxLength={80} />
        </Field>
        <Field>
          <FieldLabel htmlFor="new-webhook-url">Address (https)</FieldLabel>
          <Input id="new-webhook-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://n8n.example.com/webhook/…" maxLength={2000} autoComplete="off" />
        </Field>
        <Events chosen={events} onChange={setEvents} />
      </SettingsSection>
    </form>
  );
}

function WebhookRow({ hook: w, log, pending, run, onSecret }: { hook: WebhookInfo; log: WebhookLogEntry[]; pending: boolean; run: Run; onSecret: (value: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(w.name);
  const [events, setEvents] = useState<string[]>(w.events);
  const { confirm, dialog } = useConfirm();
  return (
    <li className="space-y-3 py-4 text-sm first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-medium [overflow-wrap:anywhere]">{w.name}</span>
        <span className="font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">{w.address}</span>
        {!w.enabled && <span className="text-destructive">{OFF[w.disabledReason ?? "owner"]}</span>}
        <Button type="button" variant="ghost" size="icon" className="ml-auto text-muted-foreground max-md:size-11" disabled={pending} aria-label={`Delete ${w.name}`} onClick={async () => { if (await confirm({ title: `Delete the Webhook “${w.name}”?`, description: "Nothing more is sent to it.", confirmLabel: "Delete Webhook" })) run(async () => unwrap(await deleteWebhook(w.id)), "Webhook deleted"); }}><Trash2 aria-hidden /></Button>
      </div>
      <p className="flex flex-wrap items-center gap-x-2 text-muted-foreground">Webhook id <code className="font-mono text-xs [overflow-wrap:anywhere]">{w.id}</code><CopyButton text={w.id} what={`the id of ${w.name}`} variant="ghost" className="max-md:h-11" /></p>
      {editing ? (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(async () => { unwrap(await updateWebhook(w.id, { name, events })); setEditing(false); }, "Saved"); }}>
          <Field>
            <FieldLabel htmlFor={`webhook-name-${w.id}`}>Name</FieldLabel>
            <Input id={`webhook-name-${w.id}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </Field>
          <Events chosen={events} onChange={setEvents} />
          <div className="flex gap-2"><Button size="sm" type="submit" disabled={pending || !name.trim()}>Save</Button><Button size="sm" variant="ghost" type="button" onClick={() => { setEditing(false); setName(w.name); setEvents(w.events); }}>Cancel</Button></div>
        </form>
      ) : (
        <p className="text-muted-foreground">{w.events.length ? <>Gets: {w.events.map((e) => EVENTS.find((x) => x.id === e)?.label ?? e).join("; ")}.</> : "Gets no events yet: choose some."} {w.replacingSecret && "The old secret still signs for 24 hours after a new one."}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {!editing && <Button size="sm" variant="outline" disabled={pending} onClick={() => setEditing(true)}>Name and events</Button>}
        <Button size="sm" variant="outline" disabled={pending || !w.enabled} onClick={() => run(async () => unwrap(await sendTestWebhook(w.id)), "Test event sent")}>Send test event</Button>
        <Button size="sm" variant="outline" disabled={pending} onClick={async () => { if (await confirm({ title: `Replace the secret of “${w.name}”?`, description: "The old one keeps signing for 24 hours, so the receiver can switch without a gap.", confirmLabel: "Replace secret", destructive: false })) run(async () => onSecret(unwrap(await replaceWebhookSecret(w.id))), "New secret made"); }}>Replace secret</Button>
        <Button size="sm" variant="outline" disabled={pending} onClick={() => run(async () => unwrap(await setWebhookEnabled(w.id, !w.enabled)), w.enabled ? "Switched off" : "Switched on; nothing missed is resent")}>{w.enabled ? "Switch off" : "Switch on"}</Button>
      </div>
      <Log log={log} name={w.name} pending={pending} run={run} canResend={w.enabled} />
      {dialog}
    </li>
  );
}

/** A Webhook's log: its sends with their state, and Send again for a failed one. */
export function Log({ log, name, pending, run, canResend }: { log: WebhookLogEntry[]; name: string; pending: boolean; run: Run; canResend: boolean }) {
  if (!log.length) return <p className="text-muted-foreground">Nothing sent yet.</p>;
  return (
    <details>
      <summary className="cursor-pointer text-muted-foreground">Log of {name}: {log.length} {log.length === 1 ? "send" : "sends"}</summary>
      <Table className="mt-2 text-xs">
        <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Event</TableHead><TableHead>About</TableHead><TableHead>State</TableHead><TableHead>Answer</TableHead><TableHead className="text-right">Tries</TableHead><TableHead><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
        <TableBody>
          {log.map((s) => (
            <TableRow key={s.id}>
              <TableCell>{when(s.at)}</TableCell><TableCell className="font-mono">{s.type}</TableCell><TableCell>{s.about ?? ""}</TableCell>
              <TableCell className={s.state === "failed" ? "text-destructive" : ""}>{STATE[s.state] ?? s.state}</TableCell>
              <TableCell>{[s.statusCode, s.failure ? FAILURE[s.failure] ?? s.failure : null].filter(Boolean).join(", ")}</TableCell>
              <TableCell className="text-right tabular-nums">{s.attempts}</TableCell>
              <TableCell>{s.state === "failed" && canResend && <Button type="button" variant="link" size="text" disabled={pending} onClick={() => run(async () => unwrap(await resendWebhookSend(s.id)), "Sent again")}>Send again</Button>}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </details>
  );
}
