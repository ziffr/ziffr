"use client";
// One Feed's details (GLOSSARY: Feed, Feed Key) in the Slide-over beside the Feeds table (spec 0012): how it is doing, its
// Metrics, "Feed wins over other channels", how often it runs, its keys, renaming and deleting. Owners and Admins only: the
// page hands it nothing to anyone else and the core checks every action again. A new key's secret is held by the list above,
// so closing this panel does not lose it; it is shown once and never sent to the browser again.
import { useRef, useState } from "react";
import { ChevronDown, Trash2 } from "lucide-react";
import { unwrap } from "@/lib/action-error";
import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { useConfirm } from "@/components/confirm-dialog";
import { createFeedKey, deleteFeed, renameFeed, revokeFeedKey, setFeedWinsOverPeople } from "@/app/feed-actions";
import type { FeedInfo } from "@ziffr/core/feeds";
import type { AccessLogEntry } from "@ziffr/core/access-log";
import { callTime, RecentCalls } from "@/components/recent-calls";
import { formatDate } from "@ziffr/core/format";
import { FeedScheduleField } from "./feed-schedule-field";
import { FeedCheckPanel } from "./feed-check-panel";
import { SendValues, type SendSetup } from "./send-values";
import { FeedRunPanel } from "./feed-run-panel";

/** The day `n` days from now, as a date field writes it. */
export const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

/** How a part of the panel runs an action: the list above owns the pending state and the toasts. */
export type Run = (f: () => Promise<unknown>, ok?: string) => void;

/** One foldable part of the panel; what is typed in it stays while it is folded. */
function Part({ title, detail, open, shown, onShownChange, children }: { title: string; detail?: string; open?: boolean; shown?: boolean; onShownChange?: (open: boolean) => void; children: React.ReactNode }) {
  return (
    <Collapsible defaultOpen={open} {...(shown === undefined ? {} : { open: shown, onOpenChange: onShownChange })} className="border-t border-border pt-1">
      <CollapsibleTrigger className="group flex min-h-11 w-full items-center gap-2 text-left font-medium focus-visible:outline-2 focus-visible:outline-ring">
        <ChevronDown aria-hidden className="size-4 shrink-0 -rotate-90 transition-transform group-data-panel-open:rotate-0" />
        <span className="flex-1">{title}</span>
        {detail && <span className="font-normal text-muted-foreground">{detail}</span>}
      </CollapsibleTrigger>
      <CollapsibleContent keepMounted className="space-y-3 pt-1 pb-3">{children}</CollapsibleContent>
    </Collapsible>
  );
}

/** Everything about one Feed. `secret` is a key just made here; `onDeleted` closes the panel. */
export function FeedDetails({ feed: f, send, feeds, logs, pending, run, secret, onKeyMade, onDeleted }: { feed: FeedInfo; send: SendSetup; feeds: { id: string; name: string; metricCount?: number; hasKey?: boolean }[]; logs: Record<number, AccessLogEntry[]>; pending: boolean; run: Run; secret: string | undefined; onKeyMade: (secret: string) => void; onDeleted: () => void }) {
  const [keyName, setKeyName] = useState("");
  const [addingKey, setAddingKey] = useState(false);
  const [expires, setExpires] = useState(inDays(90));
  const [renaming, setRenaming] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  const active = f.keys.filter((k) => !k.revoked).length;
  const iconBtn = "ml-auto text-muted-foreground max-md:size-11";
  // "Send values" is folded until asked for; the buttons that lead to it open it and bring it into view.
  const [sending, setSending] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const sendPart = useRef<HTMLDivElement>(null);
  const toSend = (withTemplates: boolean) => {
    setSending(true);
    if (withTemplates) setTemplatesOpen(true);
    requestAnimationFrame(() => sendPart.current?.scrollIntoView?.({ block: "start", behavior: "smooth" }));
  };
  // The newest key that still works, by name only: its value is never known here.
  const sendKeyName = [...f.keys].filter((k) => !k.revoked).sort((a, b) => b.id - a.id)[0]?.name;
  return (
    <div className="space-y-3 px-4 pb-6 text-sm">
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
        <span>{f.keyless ? "Ziffr fills this Feed itself. It takes no key." : f.last_call ? `last call ${callTime(f.last_call)}` : "no calls yet"}</span>
        {f.last_call_outcome && <span>last batch: {f.last_call_outcome}</span>}
        {f.last_call_trigger && <span>{f.last_call_trigger === "change" ? "started by a change in the source" : "started on a schedule"}</span>}
        <span>last 24 hours: {f.recorded_today} recorded{f.refused_today ? <>, <span className="text-destructive">{f.refused_today} refused</span></> : null}</span>
      </p>
      {!f.keyless && (f.too_rare ?? []).map((w) => <p key={w} className="text-destructive">{w}</p>)}
      {!f.keyless && f.timing_note && <p className="text-muted-foreground">{f.timing_note}</p>}
      {!f.keyless && <FeedRunPanel feedId={f.id} />}
      {!f.keyless && <FeedCheckPanel feedId={f.id} feedName={f.name} />}

      <Part title="Metrics" detail={String(f.metrics.length)} open>
        {f.metrics.length ? <p className="[overflow-wrap:anywhere]">Submits to {f.metrics.map((m) => m.name).join(", ")}.</p> : <p>Submits to no Metric yet: choose it under a Metric’s Settings.</p>}
        <label className="flex min-h-11 items-start gap-3 py-1" htmlFor={`feed-wins-${f.id}`}>
          <NativeCheckbox id={`feed-wins-${f.id}`} className="mt-0.5 size-5" checked={f.wins_over_people} disabled={pending} onChange={(e) => run(() => setFeedWinsOverPeople(f.id, e.target.checked), e.target.checked ? "This Feed now wins" : "A value entered by hand now stays")} />
          <span><span className="font-medium">Feed wins over other channels</span><br /><span className="text-muted-foreground">When on, a changed set from this Feed replaces what people entered by hand on a Metric set to Last; values from other programs stay. When off, a value entered by hand stays and the Feed’s changed set is refused.</span></span>
        </label>
      </Part>

      {(!f.keyless || active > 0) && <Part title="Keys" detail={`${active} active`} open>
        <p className="text-muted-foreground">{f.keyless ? "Ziffr fills this Feed itself, so it needs no key. Revoke any key left from before." : "Keep a Feed Key secret, and revoke it if in doubt."}</p>
        {f.keys.length > 0 && (
          <ul className="divide-y divide-border rounded-[var(--radius-control)] border border-border">
            {f.keys.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2">
                <span className="font-medium [overflow-wrap:anywhere]">{k.name}</span>
                <span className="font-mono text-xs text-muted-foreground">zk_{k.prefix}_…</span>
                <span className="text-muted-foreground">{k.revoked ? "revoked" : `until ${formatDate(k.expires_on)}`}</span>
                {!k.revoked && <Button type="button" variant="ghost" size="icon" className={iconBtn} aria-label={`Revoke ${k.name}`} disabled={pending} onClick={() => run(() => revokeFeedKey(k.id), "Key revoked")}><Trash2 aria-hidden /></Button>}
                <RecentCalls calls={logs[k.id]} />
              </li>
            ))}
          </ul>
        )}
        {f.keyless ? null : !addingKey ? <Button type="button" variant={active ? "outline" : "default"} size="sm" className="max-md:h-11" onClick={() => setAddingKey(true)}>{active ? "New Feed Key" : "Make a key"}</Button> : (
          <form className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); run(async () => { onKeyMade(unwrap(await createFeedKey(f.id, { name: keyName, expiresOn: expires }))); setKeyName(""); setAddingKey(false); }, "Key created"); }}>
            <Field>
              <FieldLabel htmlFor={`feed-key-name-${f.id}`}>Key name</FieldLabel>
              <Input id={`feed-key-name-${f.id}`} value={keyName} onChange={(e) => setKeyName(e.target.value)} placeholder="e.g. Nightly run" maxLength={80} />
            </Field>
            <Field>
              <FieldLabel htmlFor={`feed-key-until-${f.id}`}>Until</FieldLabel>
              <Input id={`feed-key-until-${f.id}`} type="date" value={expires} min={inDays(1)} max={inDays(365)} onChange={(e) => setExpires(e.target.value)} />
            </Field>
            <Button type="submit" className="max-md:h-11 sm:justify-self-start" disabled={pending || !keyName.trim()}>Create Feed Key</Button>
          </form>
        )}
        {secret && (
          <div className="space-y-2 rounded-[var(--radius-control)] bg-muted p-3">
            <Field>
              <FieldLabel htmlFor={`feed-secret-${f.id}`}>Your Feed Key. It is shown only once: copy it now and keep it secret.</FieldLabel>
              <div className="flex flex-wrap items-center gap-2">
                <Input id={`feed-secret-${f.id}`} readOnly value={secret} onFocus={(e) => e.target.select()} aria-label="New Feed Key" className="min-w-0 flex-1 font-mono" />
                <CopyButton text={secret} what="the Feed Key" className="max-md:h-11" />
              </div>
            </Field>
            <p className="text-xs text-muted-foreground">Where the Feed runs, set it as <code className="font-mono">ZIFFR_FEED_KEY</code>.</p>
            <Button type="button" size="sm" className="max-md:h-11" onClick={() => toSend(false)}>Next: send values</Button>
          </div>
        )}
      </Part>}

      {!f.keyless && <div ref={sendPart}>
        <Part title="Send values" shown={sending} onShownChange={setSending}>
          <SendValues setup={send} feeds={feeds} feedId={f.id} metricIds={f.metrics.map((m) => m.id)} keyName={sendKeyName} templatesOpen={templatesOpen} onTemplatesOpenChange={setTemplatesOpen} />
        </Part>
      </div>}

      {f.change_address && <Part title="When something changes" open>
        <p className="text-muted-foreground">The source system calls this address to run the Feed’s automation at once. It does so only when Something changed is switched on in n8n. If you changed its path there, use the Production URL n8n shows.</p>
        <div className="flex flex-wrap items-center gap-2">
          <Input readOnly value={f.change_address} onFocus={(e) => e.target.select()} aria-label="Webhook address" className="min-w-0 flex-1 font-mono max-md:h-11" />
          <CopyButton text={f.change_address} what="the webhook address" className="max-md:h-11" />
        </div>
      </Part>}

      {!f.keyless && <Part title="Schedule and file">
        <FeedScheduleField feedId={f.id} setting={f.schedule} onDownloadAgain={() => toSend(true)} />
      </Part>}

      <Part title="Rename or delete">
        {renaming === null ? (
          <Button type="button" variant="outline" size="sm" className="max-md:h-11" onClick={() => setRenaming(f.name)}>Rename</Button>
        ) : (
          <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); run(async () => { unwrap(await renameFeed(f.id, renaming)); setRenaming(null); }, "Renamed"); }}>
            <Input value={renaming} onChange={(e) => setRenaming(e.target.value)} maxLength={80} aria-label="Feed name" className="w-48" autoFocus />
            <Button size="sm" type="submit" className="max-md:h-11" disabled={pending || !renaming.trim()}>Save</Button>
            <Button size="sm" variant="ghost" type="button" className="max-md:h-11" onClick={() => setRenaming(null)}>Cancel</Button>
          </form>
        )}
        <div>
          <Button type="button" variant="outline" size="sm" className="text-destructive max-md:h-11" disabled={pending} onClick={async () => { if (await confirm({ title: `Delete the Feed “${f.name}”?`, description: "Its keys stop at once; its values stay.", confirmLabel: "Delete Feed" })) run(async () => { unwrap(await deleteFeed(f.id)); onDeleted(); }, "Feed deleted"); }}><Trash2 aria-hidden /> Delete Feed</Button>
        </div>
      </Part>
      {dialog}
    </div>
  );
}
