"use client";
// Feeds (GLOSSARY: Feed, Feed Key) in the workspace settings (spec 0012): each Feed with its keys, the Metrics it
// submits to and how it is doing, a form to make one, and a new key's secret once. Owners and Admins only; the core
// checks again.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { SettingsSection } from "@/components/page-templates";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { useConfirm } from "@/components/confirm-dialog";
import { createFeed, createFeedKey, deleteFeed, renameFeed, revokeFeedKey, setFeedWinsOverPeople } from "@/app/feed-actions";
import type { FeedInfo } from "@ziffr/core/feeds";
import type { AccessLogEntry } from "@ziffr/core/access-log";
import { callTime, RecentCalls } from "@/components/recent-calls";
import { formatDate } from "@ziffr/core/format";

const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

/** The workspace's Feeds and a form to make one. */
export function Feeds({ feeds, logs }: { feeds: FeedInfo[]; logs: Record<number, AccessLogEntry[]> }) {
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(false);
  const run = (f: () => Promise<unknown>, ok?: string) => start(async () => { try { unwrap(await f()); if (ok) toast.success(ok); } catch (err) { toast.error("Not done", { description: shown(err) }); } });
  return (
    <>
      <SettingsSection
        title="Feeds"
        description="A Feed brings in values from another system, with a Feed Key that can only record, never read. Choose a Feed under a Metric’s Settings."
      >
        {feeds.length === 0 && <p className="text-sm text-muted-foreground">No Feeds yet.</p>}
        {feeds.length > 0 && <p className="text-sm text-muted-foreground">Keep a Feed Key secret, and revoke it if in doubt.</p>}
        <ul className="divide-y divide-border">
          {feeds.map((f) => <FeedRow key={f.id} feed={f} logs={logs} pending={pending} run={run} />)}
        </ul>
      </SettingsSection>
      {!adding ? <Button type="button" variant="outline" className="self-start" onClick={() => setAdding(true)}>New Feed</Button> : (
      <form onSubmit={(e) => { e.preventDefault(); run(async () => { unwrap(await createFeed(name)); setName(""); setAdding(false); }, "Feed created"); }}>
        <SettingsSection title="New Feed" footer={<Button type="submit" disabled={pending || !name.trim()}>Create Feed</Button>}>
          <Field>
            <FieldLabel htmlFor="new-feed-name">Name</FieldLabel>
            <Input id="new-feed-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. HubSpot" maxLength={80} />
          </Field>
        </SettingsSection>
      </form>
      )}
    </>
  );
}

function FeedRow({ feed: f, logs, pending, run }: { feed: FeedInfo; logs: Record<number, AccessLogEntry[]>; pending: boolean; run: (f: () => Promise<unknown>, ok?: string) => void }) {
  const [keyName, setKeyName] = useState("");
  const [addingKey, setAddingKey] = useState(false);
  const [expires, setExpires] = useState(inDays(90));
  const [secret, setSecret] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  const iconBtn = "ml-auto text-muted-foreground max-md:size-11";
  return (
    <li className="space-y-3 py-4 text-sm first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {renaming === null ? (
          <Button type="button" variant="link" size="text" className="font-medium text-foreground [overflow-wrap:anywhere]" onClick={() => setRenaming(f.name)} aria-label={`Rename ${f.name}`}>{f.name}</Button>
        ) : (
          <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); run(async () => { unwrap(await renameFeed(f.id, renaming)); setRenaming(null); }, "Renamed"); }}>
            <Input value={renaming} onChange={(e) => setRenaming(e.target.value)} maxLength={80} aria-label="Feed name" className="w-48" autoFocus />
            <Button size="sm" type="submit" disabled={pending || !renaming.trim()}>Save</Button>
            <Button size="sm" variant="ghost" type="button" onClick={() => setRenaming(null)}>Cancel</Button>
          </form>
        )}
        <span className="text-muted-foreground">{f.last_call ? `last call ${callTime(f.last_call)}` : "no calls yet"}</span>
        {f.last_call_outcome && <span className="text-muted-foreground">last batch: {f.last_call_outcome}</span>}
        <span className="text-muted-foreground">last 24 hours: {f.recorded_today} recorded{f.refused_today ? <>, <span className="text-destructive">{f.refused_today} refused</span></> : null}</span>
        <Button type="button" variant="ghost" size="icon" className={iconBtn} disabled={pending} aria-label={`Delete ${f.name}`} onClick={async () => { if (await confirm({ title: `Delete the Feed “${f.name}”?`, description: "Its keys stop at once; its values stay.", confirmLabel: "Delete Feed" })) run(() => deleteFeed(f.id), "Feed deleted"); }}><Trash2 aria-hidden /></Button>
      </div>
      <p className="text-muted-foreground">{f.metrics.length ? <>Submits to {f.metrics.map((m) => m.name).join(", ")}.</> : "Submits to no Metric yet: choose it under a Metric’s Settings."}</p>
      <label className="flex min-h-11 items-start gap-3 py-1" htmlFor={`feed-wins-${f.id}`}>
        <NativeCheckbox id={`feed-wins-${f.id}`} className="mt-0.5 size-5" checked={f.wins_over_people} disabled={pending} onChange={(e) => run(() => setFeedWinsOverPeople(f.id, e.target.checked), e.target.checked ? "This Feed now wins" : "A value entered by hand now stays")} />
        <span><span className="font-medium">Feed wins over other channels</span><br /><span className="text-muted-foreground">When on, a changed set from this Feed replaces what people entered by hand; values from other programs stay. When off, a value entered by hand stays and the Feed’s changed set is refused.</span></span>
      </label>
      {f.keys.length > 0 && (
        <ul className="divide-y divide-border rounded-[var(--radius-control)] border border-border">
          {f.keys.map((k) => (
            <li key={k.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2">
              <span className="font-medium">{k.name}</span>
              <span className="font-mono text-xs text-muted-foreground">zk_{k.prefix}_…</span>
              <span className="text-muted-foreground">{k.revoked ? "revoked" : `until ${formatDate(k.expires_on)}`}</span>
              {!k.revoked && <Button type="button" variant="ghost" size="icon" className={iconBtn} aria-label={`Revoke ${k.name}`} disabled={pending} onClick={() => run(() => revokeFeedKey(k.id), "Key revoked")}><Trash2 aria-hidden /></Button>}
              <RecentCalls calls={logs[k.id]} />
            </li>
          ))}
        </ul>
      )}
      {!addingKey ? <Button type="button" variant="outline" size="sm" onClick={() => setAddingKey(true)}>New Feed Key</Button> : (
      <form className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); run(async () => { setSecret(unwrap(await createFeedKey(f.id, { name: keyName, expiresOn: expires }))); setKeyName(""); }, "Key created"); }}>
        <Field>
          <FieldLabel htmlFor={`feed-key-name-${f.id}`}>Key name</FieldLabel>
          <Input id={`feed-key-name-${f.id}`} value={keyName} onChange={(e) => setKeyName(e.target.value)} placeholder="e.g. Nightly run" maxLength={80} />
        </Field>
        <Field>
          <FieldLabel htmlFor={`feed-key-until-${f.id}`}>Until</FieldLabel>
          <Input id={`feed-key-until-${f.id}`} type="date" value={expires} min={inDays(1)} max={inDays(365)} onChange={(e) => setExpires(e.target.value)} />
        </Field>
        <Button type="submit" variant="outline" disabled={pending}>Create Feed Key</Button>
      </form>
      )}
      {secret && (
        <Field>
          <FieldLabel htmlFor={`feed-secret-${f.id}`}>Copy it now; it is not shown again. Set it as <code className="font-mono">ZIFFR_FEED_KEY</code> where the Feed runs.</FieldLabel>
          <Input id={`feed-secret-${f.id}`} readOnly value={secret} onFocus={(e) => e.target.select()} aria-label="New Feed Key" className="font-mono" />
        </Field>
      )}
      {dialog}
    </li>
  );
}
