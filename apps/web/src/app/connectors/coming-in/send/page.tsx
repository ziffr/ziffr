// Connections → Coming in → Send values with a Feed (specs 0043, 0095; GLOSSARY: Feed Key, Access Key, MCP Server): the third
// step of setting up a Feed, a command to copy for a Metric, and the other ways to connect. Security: only Metrics this
// person sees that take values from a program (decided by the core); keys are listed by name only, never a value (it is
// shown once, when made); the Feeds and their keys are listed for Owners and Admins only.
import Link from "next/link";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { sendableMetrics } from "@ziffr/core/send-values-options";
import { listFeeds } from "@ziffr/core/feeds";
import { listAccessKeys } from "@ziffr/core/access-keys";
import { feedTemplates, makeTemplates } from "@ziffr/core/feed-template-download";
import { SITE_URL } from "@/lib/sign-in";
import { N8N_REACHES_ZIFFR } from "@/lib/automation";
import { SendValues, type PickKey } from "../../send/send-values";
import { SubPage } from "../../rows";

export default async function SendPage({ searchParams }: { searchParams: Promise<{ feed?: string }> }) {
  const actor = await currentActor();
  const [metrics, demo, { feed: feedParam }] = await Promise.all([sendableMetrics(actor), isDemo(), searchParams]);
  // A Guest cannot make Access Keys, so they are not told to.
  const canKey = actor.role !== "guest";
  const canFeed = actor.role === "owner" || actor.role === "admin";
  const feeds = canFeed && !demo ? await listFeeds(actor) : [];
  // Names only: a key's value is never available after it was made.
  const mine = canKey && !demo ? (await listAccessKeys(actor)).filter((k) => k.created_by === actor.personId && k.kind === "program" && !k.revoked && k.scopes.includes("values:submit")) : [];
  const keys: PickKey[] = [
    ...feeds.flatMap((f) => [...f.keys].filter((k) => !k.revoked).sort((a, b) => b.id - a.id).map((k) => ({ value: `feed:${k.id}`, name: k.name, route: "feed" as const, feedId: f.id, feedName: f.name }))),
    ...mine.map((k) => ({ value: `person:${k.id}`, name: k.name, route: "person" as const, feedId: null, feedName: null })),
  ];
  return (
    <SubPage tab="coming-in" also={canKey ? { href: "/settings/keys", label: "Your Access Keys" } : undefined}>
      <SendValues address={SITE_URL} automationAddress={N8N_REACHES_ZIFFR} metrics={metrics} keys={keys} feeds={feeds.map((f) => ({ id: f.id, name: f.name, metricCount: f.metrics.length }))} templates={canFeed ? feedTemplates() : []} makeTemplates={canFeed ? makeTemplates() : []} canFeed={canFeed} demo={demo} initialFeedId={typeof feedParam === "string" ? feedParam : undefined} />
      {canKey && <p className="text-sm text-muted-foreground">Rather ask an AI assistant to record a number? <Link href="/settings/assistants" className="underline underline-offset-4">Connected assistants</Link> shows how.</p>}
    </SubPage>
  );
}
