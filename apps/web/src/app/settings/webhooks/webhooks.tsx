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
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useConfirm } from "@/components/confirm-dialog";
import { RelativeTime } from "@/components/relative-time";
import { CopyButton } from "@/components/copy-button";
import { EventPicker, eventsSummary, TestEvent, WebhookFilter, type FilterChoice, type FilterOption } from "@/components/webhook-events";
import { shown, unwrap } from "@/lib/action-error";
import { createWebhook, deleteWebhook, replaceWebhookSecret, resendWebhookSend, sendTestWebhook, setWebhookEnabled, updateWebhook } from "@/app/webhook-actions";

const STATE: Record<string, string> = { queued: "waiting", sending: "sending", retrying: "will try again", delivered: "delivered", failed: "failed", dropped: "not sent" };
const FAILURE: Record<string, string> = { timeout: "no answer in time", network: "could not connect", refused: "address refused", too_big: "message too big", status: "the address refused it", gone: "the address is gone (410)", key: "secret missing", offer_outside: "Not sent: the Offer of this Metric does not allow sending it outside the Workspace members" };
export const OFF: Record<string, string> = { owner: "switched off", failing: "switched off because it kept failing", gone: "switched off because its address is gone" };

export type Run = (f: () => Promise<unknown>, ok?: string) => void;

/** What the filter of a Workspace Webhook can offer: the Workflows, the Metrics this person sees and the most of each. */
export type FilterOptions = { workflows: FilterOption[]; metrics: FilterOption[]; max: number };

const NO_FILTER: FilterChoice = { onlyWorkflowIds: [], onlyMetricIds: [] };
const NO_OPTIONS: FilterOptions = { workflows: [], metrics: [], max: 100 };

/** The narrowing in one line; empty when there is none. */
function onlyWords(value: FilterChoice, options: FilterOptions): string {
  const part = (word: string, ids: number[], from: FilterOption[]) => {
    if (!ids.length) return "";
    const names = from.filter((o) => ids.includes(o.id)).map((o) => o.name);
    const more = ids.length - names.length;
    return `${word}: ${[...names.slice(0, 3), ...(names.length > 3 || more ? [`${ids.length - Math.min(names.length, 3)} more`] : [])].join(", ")}`;
  };
  return [part("Workflows", value.onlyWorkflowIds, options.workflows), part("Metrics", value.onlyMetricIds, options.metrics)].filter(Boolean).join("; ");
}

/** The workspace's Webhooks and a form to add one. */
export function Webhooks({ webhooks, logs, limits, options = NO_OPTIONS }: { options?: FilterOptions; webhooks: WebhookInfo[]; logs: Record<string, WebhookLogEntry[]>; limits: { most: number; days: number; perDay: number; sentToday: number; trial: boolean; numberStyle: NumberStyle } }) {
  const [pending, start] = useTransition();
  const [secret, setSecret] = useState<{ name: string; value: string } | null>(null);
  const run: Run = (f, ok) => start(async () => { try { await f(); if (ok) toast.success(ok); } catch (err) { toast.error("Not done", { description: shown(err) }); } });
  return (
    <>
      <SettingsSection
        title="Workspace Webhooks"
        description={<>An address outside Ziffr that gets a signed message when something happens here. Up to {limits.most} Webhooks and {formatNumber(limits.perDay, 0, limits.numberStyle)} messages a day.{limits.trial && " In a trial the address has to be public."}</>}
      >
        <p className="text-sm text-muted-foreground">
          Used today: {formatNumber(Math.min(limits.sentToday, limits.perDay), 0, limits.numberStyle)} of {formatNumber(limits.perDay, 0, limits.numberStyle)} messages (the day ends at midnight UTC).
          {limits.sentToday >= limits.perDay && " The limit is reached: what is still to be sent waits until tomorrow."}
        </p>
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
          {webhooks.map((w) => <WebhookRow key={w.id} options={options} hook={w} log={logs[w.id] ?? []} pending={pending} run={run} onSecret={(value) => setSecret({ name: w.name, value })} />)}
        </ul>
      </SettingsSection>
    </>
  );
}

/** The form for a Webhook of the whole Workspace (Owners and Admins); `whom` is the choice it was picked with. */
export function WorkspaceAddForm({ whom, pending, run, onSecret, options = NO_OPTIONS }: { options?: FilterOptions; whom: React.ReactNode; pending: boolean; run: Run; onSecret: (s: { name: string; value: string }) => void }) {
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<string[]>(["action.created", "action.done"]);
  const [only, setOnly] = useState<FilterChoice>(NO_FILTER);
  return (
    <form onSubmit={(e) => { e.preventDefault(); run(async () => { const made = unwrap(await createWebhook({ name, url, events, ...only })); onSecret({ name, value: made.secret }); setName(""); setUrl(""); setOnly(NO_FILTER); }, "Webhook added"); }}>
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
        <EventPicker chosen={events} onChange={setEvents} />
        <WebhookFilter workflows={options.workflows} metrics={options.metrics} max={options.max} value={only} onChange={setOnly} />
      </SettingsSection>
    </form>
  );
}

function WebhookRow({ hook: w, log, pending, run, onSecret, options }: { options: FilterOptions; hook: WebhookInfo; log: WebhookLogEntry[]; pending: boolean; run: Run; onSecret: (value: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(w.name);
  const [events, setEvents] = useState<string[]>(w.events);
  const saved: FilterChoice = { onlyWorkflowIds: w.onlyWorkflowIds ?? [], onlyMetricIds: w.onlyMetricIds ?? [] };
  const [only, setOnly] = useState<FilterChoice>(saved);
  // The filter is sent only when it was changed, so saving a name never widens or narrows what it gets.
  const change = () => (JSON.stringify(only) === JSON.stringify(saved) ? {} : only);
  const narrowed = onlyWords(saved, options);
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
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(async () => { unwrap(await updateWebhook(w.id, { name, events, ...change() })); setEditing(false); }, "Saved"); }}>
          <Field>
            <FieldLabel htmlFor={`webhook-name-${w.id}`}>Name</FieldLabel>
            <Input id={`webhook-name-${w.id}`} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          </Field>
          <EventPicker chosen={events} onChange={setEvents} />
          <WebhookFilter workflows={options.workflows} metrics={options.metrics} max={options.max} value={only} onChange={setOnly} />
          <div className="flex gap-2"><Button size="sm" type="submit" disabled={pending || !name.trim()}>Save</Button><Button size="sm" variant="ghost" type="button" onClick={() => { setEditing(false); setName(w.name); setEvents(w.events); setOnly(saved); }}>Cancel</Button></div>
        </form>
      ) : (
        <p className="text-muted-foreground">{w.events.length ? <>Gets: {eventsSummary(w.events)}.</> : "Gets no events yet: choose some."} {narrowed && `Only ${narrowed}.`} {w.replacingSecret && "The old secret still signs for 24 hours after a new one."}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {!editing && <Button size="sm" variant="outline" disabled={pending} onClick={() => setEditing(true)}>Change</Button>}
        <TestEvent name={w.name} events={w.events} disabled={pending || !w.enabled} onSend={(event) => run(async () => unwrap(await sendTestWebhook(w.id, event)), "Test event sent")} />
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
              <TableCell><RelativeTime at={s.at} /></TableCell><TableCell className="font-mono">{s.type}</TableCell><TableCell>{s.about ?? ""}</TableCell>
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
