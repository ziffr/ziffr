"use client";
// Feeds (GLOSSARY: Feed, Feed Key) in the workspace settings (spec 0012): each Feed with its keys, the Metrics it
// submits to and how it is doing, a form to make one, and a new key's secret once. Owners and Admins only; the core
// checks again.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import Link from "next/link";
import { Check, Trash2 } from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { SettingsSection } from "@/components/page-templates";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeCheckbox } from "@/components/ui/native-checkbox";
import { useConfirm } from "@/components/confirm-dialog";
import { createFeed, createFeedKey, deleteFeed, renameFeed, revokeFeedKey, setFeedWinsOverPeople } from "@/app/feed-actions";
import type { FeedInfo } from "@ziffr/core/feeds";
import type { AccessLogEntry } from "@ziffr/core/access-log";
import { FeedScheduleField } from "./feed-schedule-field";
import { callTime, RecentCalls } from "@/components/recent-calls";
import { FeedCheckPanel } from "./feed-check-panel";
import { formatDate } from "@ziffr/core/format";

const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

const STEPS = ["Name it", "Make a key", "Send values"];

/** The three steps of setting up a Feed, the current one marked (done ones ticked). */
function Steps({ current }: { current: 1 | 2 | 3 }) {
  return (
    <ol className="flex flex-wrap gap-x-6 gap-y-2 text-sm" aria-label="Setting up a Feed">
      {STEPS.map((label, i) => {
        const n = i + 1;
        return (
          <li key={label} className="flex items-center gap-2" aria-current={n === current ? "step" : undefined}>
            <span className={`flex size-6 items-center justify-center rounded-full text-xs font-medium ${n < current ? "bg-good-ground text-good" : n === current ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>{n < current ? <Check className="size-3.5" aria-label="done" /> : n}</span>
            <span className={n === current ? "font-medium" : "text-muted-foreground"}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

const hasKey = (f: FeedInfo) => f.keys.some((k) => !k.revoked);

/** The workspace's Feeds and a form to make one: name it, make its key, send values (the three steps are marked). */
export function Feeds({ feeds, logs }: { feeds: FeedInfo[]; logs: Record<number, AccessLogEntry[]> }) {
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [adding, setAdding] = useState(feeds.length === 0);
  // The Feed the person was just taken on with: step 2 (its key form is open) or 3 (the key was made).
  const [guide, setGuide] = useState<{ feedId: string; step: 2 | 3 } | null>(null);
  const needsKey = feeds.find((f) => !hasKey(f));
  const current: 1 | 2 | 3 = adding ? 1 : guide ? guide.step : needsKey ? 2 : feeds.length === 0 ? 1 : 3;
  const run = (f: () => Promise<unknown>, ok?: string) => start(async () => { try { unwrap(await f()); if (ok) toast.success(ok); } catch (err) { toast.error("Not done", { description: shown(err) }); } });
  return (
    <>
      <Steps current={current} />
      <SettingsSection
        title="Feeds"
        description="A Feed brings in values from another system, with a Feed Key that can only record, never read. Choose a Feed under a Metric’s Settings."
      >
        {feeds.length === 0 && <p className="text-sm text-muted-foreground">No Feeds yet.</p>}
        {feeds.length > 0 && <p className="text-sm text-muted-foreground">Keep a Feed Key secret, and revoke it if in doubt.</p>}
        <ul className="divide-y divide-border">
          {feeds.map((f) => <FeedRow key={f.id} feed={f} logs={logs} pending={pending} run={run} guided={guide?.feedId === f.id && guide.step === 2} onKeyMade={() => setGuide({ feedId: f.id, step: 3 })} />)}
        </ul>
      </SettingsSection>
      {!adding ? <Button type="button" variant="outline" className="self-start" onClick={() => setAdding(true)}>New Feed</Button> : (
      <form onSubmit={(e) => { e.preventDefault(); run(async () => { const id = unwrap(await createFeed(name)) as string; setName(""); setAdding(false); setGuide({ feedId: id, step: 2 }); }, "Feed created"); }}>
        <SettingsSection title="New Feed" footer={<Button type="submit" disabled={pending || !name.trim()}>Name it and make its key</Button>}>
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

function FeedRow({ feed: f, logs, pending, run, guided, onKeyMade }: { feed: FeedInfo; logs: Record<number, AccessLogEntry[]>; pending: boolean; run: (f: () => Promise<unknown>, ok?: string) => void; guided: boolean; onKeyMade: () => void }) {
  const [keyName, setKeyName] = useState("");
  const keyText = keyName || (guided ? "Main key" : "");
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
      <FeedScheduleField feedId={f.id} setting={f.schedule} />
      <FeedCheckPanel feedId={f.id} feedName={f.name} />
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
      {!(addingKey || guided) ? <Button type="button" variant={hasKey(f) ? "outline" : "default"} size="sm" onClick={() => setAddingKey(true)}>{hasKey(f) ? "New Feed Key" : "Make a key"}</Button> : (
      <form className="grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); run(async () => { setSecret(unwrap(await createFeedKey(f.id, { name: keyText, expiresOn: expires }))); setKeyName(""); setAddingKey(false); onKeyMade(); }, "Key created"); }}>
        <Field>
          <FieldLabel htmlFor={`feed-key-name-${f.id}`}>Key name</FieldLabel>
          <Input id={`feed-key-name-${f.id}`} value={keyText} onChange={(e) => setKeyName(e.target.value)} placeholder="e.g. Nightly run" maxLength={80} />
        </Field>
        <Field>
          <FieldLabel htmlFor={`feed-key-until-${f.id}`}>Until</FieldLabel>
          <Input id={`feed-key-until-${f.id}`} type="date" value={expires} min={inDays(1)} max={inDays(365)} onChange={(e) => setExpires(e.target.value)} />
        </Field>
        <Button type="submit" disabled={pending || !keyText.trim()}>Create Feed Key</Button>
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
          <Link href={`/connectors/coming-in/send?feed=${encodeURIComponent(f.id)}`} className={buttonVariants({ size: "sm" }) + " max-md:h-11"}>Next: send values</Link>
        </div>
      )}
      {dialog}
    </li>
  );
}
