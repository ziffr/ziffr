"use client";
// Feeds (GLOSSARY: Feed, Feed Key) under Connections, Coming in (spec 0012): a table with one row per Feed (cards on a
// narrow screen), a search field, sorting by name and last call, and each Feed's details in a Slide-over with an address of
// its own (`?feed=<id>`; `?check=<id>` also opens its Check my setup). Also the form to make one. Owners and Admins only;
// the core checks again. The id in the address is only compared with the Feeds this page was handed.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, Search } from "lucide-react";
import { SettingsSection } from "@/components/page-templates";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { FeedInfo } from "@ziffr/core/feeds";
import type { AccessLogEntry } from "@ziffr/core/access-log";
import { scheduleSentence } from "@ziffr/core/feed-schedule-rules";
import { callTime } from "@/components/recent-calls";
import { FeedDetails, inDays } from "./feed-panel";
import { NewFeedForm } from "./new-feed-form";
import type { SendSetup } from "./send-values";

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

/** The keys that still work: not revoked and not past their last day. */
export const activeKeys = (f: FeedInfo, today = inDays(0)) => f.keys.filter((k) => !k.revoked && k.expires_on >= today).length;

/** What is wrong with a Feed, in a few words each; empty when nothing is. */
export function feedProblems(f: FeedInfo, today?: string): { text: string; variant: "bad" | "outline" }[] {
  return [
    ...(f.refused_today ? [{ text: `${f.refused_today} refused`, variant: "bad" as const }] : []),
    ...(f.last_call_outcome === "refused" && !f.refused_today ? [{ text: "Last batch refused", variant: "bad" as const }] : []),
    ...(f.keyless && activeKeys(f, today) ? [{ text: "Has a key it does not need", variant: "bad" as const }] : []),
    ...(f.keyless || activeKeys(f, today) ? [] : [{ text: "No active key", variant: "bad" as const }]),
    ...(!f.keyless && f.too_rare?.length ? [{ text: "Runs too rarely", variant: "bad" as const }] : []),
    ...(f.address_waiting ? [{ text: "Address waiting", variant: "outline" as const }] : []),
    ...(f.metrics.length ? [] : [{ text: "No Metric", variant: "outline" as const }]),
    ...(f.keyless || f.last_call ? [] : [{ text: "No call yet", variant: "outline" as const }]),
  ];
}

/** How the list is ordered. */
export type FeedSort = { by: "name" | "last_call"; up: boolean };

/** The Feeds that match the search (name or a Metric's name), in order. A Feed never called sorts as the oldest. */
export function shownFeeds(feeds: FeedInfo[], find: string, sort: FeedSort): FeedInfo[] {
  const q = find.trim().toLowerCase();
  const out = feeds.filter((f) => !q || f.name.toLowerCase().includes(q) || f.metrics.some((m) => m.name.toLowerCase().includes(q)));
  const by = (a: FeedInfo, b: FeedInfo) => (sort.by === "name" ? 0 : (a.last_call ?? "").localeCompare(b.last_call ?? "")) || a.name.localeCompare(b.name);
  return out.sort((a, b) => (sort.up ? by(a, b) : by(b, a)));
}

const lastCall = (f: FeedInfo) => (f.keyless ? "filled by Ziffr" : f.last_call ? callTime(f.last_call) : "never");

function Problems({ feed }: { feed: FeedInfo }) {
  const found = feedProblems(feed);
  if (!found.length) return null;
  return <span className="flex flex-wrap gap-1">{found.map((p) => <Badge key={p.text} variant={p.variant}>{p.text}</Badge>)}</span>;
}

/** The workspace's Feeds, the one form that makes a Feed (name, Metrics, schedule, key), and the panel of the Feed opened. */
export function Feeds({ feeds, logs, metrics, workspaceZone, send }: { feeds: FeedInfo[]; logs: Record<number, AccessLogEntry[]>; metrics: { id: number; name: string }[]; workspaceZone: string; send: SendSetup }) {
  const [pending, start] = useTransition();
  const [adding, setAdding] = useState(feeds.length === 0);
  // New keys by Feed, held here so that closing a Feed's panel does not lose the one showing.
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  // The Feed just made in the form, while its result shows: whether it has a key to send with.
  const [made, setMade] = useState<{ key: boolean } | null>(null);
  const [find, setFind] = useState("");
  const [sort, setSort] = useState<FeedSort>({ by: "name", up: true });
  const params = useSearchParams();
  const openId = params?.get("feed") ?? params?.get("check");
  const opened = feeds.find((f) => f.id === openId);
  // The last Feed opened stays drawn while the panel slides out.
  const [kept, setKept] = useState(opened);
  if (opened && opened !== kept) setKept(opened);

  const needsKey = feeds.find((f) => !f.keys.some((k) => !k.revoked));
  const current: 1 | 2 | 3 = adding ? (made ? (made.key ? 3 : 2) : 1) : Object.keys(secrets).length ? 3 : needsKey ? 2 : feeds.length === 0 ? 1 : 3;
  const run = (f: () => Promise<unknown>, ok?: string) => start(async () => { try { unwrap(await f()); if (ok) toast.success(ok); } catch (err) { toast.error("Not done", { description: shown(err) }); } });

  const address = (id: string | null) => {
    const url = new URL(window.location.href);
    url.searchParams.delete("feed");
    url.searchParams.delete("check");
    if (id) url.searchParams.set("feed", id);
    return url;
  };
  // pushState, so Back closes the panel; Next keeps useSearchParams in step with it.
  const open = (id: string) => window.history.pushState({ feedPanel: true }, "", address(id));
  // A panel opened from here closes by going back; one reached by a link has nothing of this page behind it.
  const close = () => { if (window.history.state?.feedPanel) window.history.back(); else window.history.replaceState(null, "", address(null)); };

  const choices = feeds.map((f) => ({ id: f.id, name: f.name, metricCount: f.metrics.length, hasKey: f.keys.some((k) => !k.revoked) }));
  const rows = shownFeeds(feeds, find, sort);
  const sortHead = (by: FeedSort["by"], label: string) => {
    const on = sort.by === by;
    const Icon = !on ? ArrowUpDown : sort.up ? ArrowUp : ArrowDown;
    return (
      <TableHead aria-sort={on ? (sort.up ? "ascending" : "descending") : undefined}>
        <Button type="button" variant="ghost" size="sm" className="-ml-2" onClick={() => setSort({ by, up: on ? !sort.up : by === "name" })}>{label}<Icon aria-hidden /></Button>
      </TableHead>
    );
  };

  return (
    <>
      <Steps current={current} />
      {adding && <NewFeedForm metrics={metrics} workspaceZone={workspaceZone} send={send} feeds={choices} onMade={(key) => setMade({ key })} canCancel={feeds.length > 0} onClose={() => { setAdding(false); setMade(null); }} />}
      <SettingsSection
        title="Feeds"
        description="A Feed brings in values from another system, with a Feed Key that can only record, never read. Choose a Feed under a Metric’s Settings."
      >
        {feeds.length === 0 ? <p className="text-sm text-muted-foreground">No Feeds yet.</p> : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-40 flex-1 sm:max-w-72">
                <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input type="search" value={find} onChange={(e) => setFind(e.target.value)} aria-label="Find a Feed" placeholder="Find a Feed" className="pl-9 max-md:h-11" />
              </div>
              <NativeSelect aria-label="Sort by" className="lg:hidden" value={`${sort.by}:${sort.up}`} onChange={(e) => { const [by, up] = e.target.value.split(":"); setSort({ by: by as FeedSort["by"], up: up === "true" }); }}>
                <option value="name:true">Name A to Z</option>
                <option value="name:false">Name Z to A</option>
                <option value="last_call:false">Latest call first</option>
                <option value="last_call:true">Oldest call first</option>
              </NativeSelect>
              {!adding && <Button type="button" variant="outline" className="ml-auto max-md:h-11" onClick={() => setAdding(true)}>New Feed</Button>}
            </div>
            {rows.length === 0 && <p className="text-sm text-muted-foreground" role="status">No Feed matches.</p>}
            {rows.length > 0 && (
              <div className="max-lg:hidden">
                <Table aria-label="Feeds">
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      {sortHead("name", "Name")}
                      {sortHead("last_call", "Last call")}
                      <TableHead className="whitespace-normal">Recorded, 24 h</TableHead>
                      <TableHead className="whitespace-normal">Refused, 24 h</TableHead>
                      <TableHead>Metrics</TableHead>
                      <TableHead>Schedule</TableHead>
                      <TableHead className="whitespace-normal">Active keys</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((f) => (
                      // The name is a button, so Enter on it clicks the row too.
                      <TableRow key={f.id} className="cursor-pointer align-top" data-state={opened?.id === f.id ? "selected" : undefined} onClick={() => open(f.id)}>
                        <TableCell className="min-w-40 space-y-1 whitespace-normal">
                          <Button type="button" variant="link" className="h-auto min-h-8 justify-start p-0 text-left whitespace-normal text-foreground [overflow-wrap:anywhere]">{f.name}</Button>
                          <Problems feed={f} />
                        </TableCell>
                        <TableCell className="whitespace-normal">{lastCall(f)}{f.last_call_outcome && <span className="block text-muted-foreground">{f.last_call_outcome}</span>}</TableCell>
                        <TableCell className="tabular-nums">{f.recorded_today}</TableCell>
                        <TableCell className={f.refused_today ? "tabular-nums text-destructive" : "tabular-nums"}>{f.refused_today}</TableCell>
                        <TableCell className="tabular-nums">{f.metrics.length}</TableCell>
                        <TableCell className="whitespace-normal">{f.keyless ? "By Ziffr" : scheduleSentence(f.schedule.schedule)}</TableCell>
                        <TableCell className="tabular-nums">{f.keyless && !activeKeys(f) ? "None needed" : activeKeys(f)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            {rows.length > 0 && (
              <ul className="space-y-2 lg:hidden" aria-label="Feeds">
                {rows.map((f) => (
                  <li key={f.id}>
                    <Button type="button" variant="outline" onClick={() => open(f.id)} className="h-auto min-h-11 w-full flex-col items-start gap-1 p-3 text-left font-normal whitespace-normal">
                      <span className="font-medium [overflow-wrap:anywhere]">{f.name}</span>
                      <Problems feed={f} />
                      <span className="text-muted-foreground">Last call: {lastCall(f)}{f.last_call_outcome ? `, ${f.last_call_outcome}` : ""}</span>
                      <span className="text-muted-foreground">Last 24 hours: {f.recorded_today} recorded, <span className={f.refused_today ? "text-destructive" : undefined}>{f.refused_today} refused</span></span>
                      <span className="text-muted-foreground">Metrics: {f.metrics.length} · Active keys: {f.keyless && !activeKeys(f) ? "none needed" : activeKeys(f)}</span>
                      {!f.keyless && <span className="text-muted-foreground">{scheduleSentence(f.schedule.schedule)}</span>}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {feeds.length === 0 && !adding && <Button type="button" variant="outline" className="self-start max-md:h-11" onClick={() => setAdding(true)}>New Feed</Button>}
      </SettingsSection>
      <Sheet open={!!opened} onOpenChange={(o) => { if (!o) close(); }}>
        <SheetContent size="wide">
          {kept && (
            <>
              <SheetHeader>
                <SheetTitle className="[overflow-wrap:anywhere]">{kept.name}</SheetTitle>
                <SheetDescription>This Feed, its Metrics and its keys.</SheetDescription>
              </SheetHeader>
              <FeedDetails key={kept.id} feed={opened ?? kept} send={send} feeds={choices} logs={logs} pending={pending} run={run} secret={secrets[kept.id]} onKeyMade={(secret) => setSecrets((s) => ({ ...s, [kept.id]: secret }))} onDeleted={close} />
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
