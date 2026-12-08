// Connectors → Coming in → Send from a program (specs 0043, 0095; GLOSSARY: Feed Key, Access Key, MCP Server): a command to
// copy for a Metric of theirs, and the other ways to connect. Security: only Metrics this person sees that take values from a
// program (decided by the core). Nothing here holds a key; the page says where one is made.
import { mcpAddress } from "@/lib/remote-mcp";
import Link from "next/link";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { sendableMetrics } from "@ziffr/core/send-values-options";
import { SITE_URL } from "@/lib/sign-in";
import { SendValues } from "../../send/send-values";
import { SubPage } from "../../rows";

export default async function SendPage() {
  const actor = await currentActor();
  const [metrics, demo] = await Promise.all([sendableMetrics(actor), isDemo()]);
  // A Guest cannot make Access Keys, so they are not told to.
  const canKey = actor.role !== "guest";
  const canFeed = actor.role === "owner" || actor.role === "admin";
  const mcp = mcpAddress();
  return (
    <SubPage tab="coming-in" also={canKey ? { href: "/settings/keys", label: "Your Access Keys" } : undefined}>
      <SendValues address={SITE_URL} metrics={metrics} canFeed={canFeed} demo={demo} />
      <section className="stock rounded-[var(--radius-card)] p-5 text-sm">
        <h2 className="mb-2 font-medium">Other ways to connect</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          <li><strong>n8n, ready made.</strong> {canFeed ? <>On a Metric, open <em>Who submits</em> and choose <em>Fill from n8n</em>: you get a ready workflow for one of the systems Ziffr has a template for, with this Ziffr&rsquo;s address already in it.</> : <>Ask an Owner or Admin: on a Metric&rsquo;s <em>Who submits</em>, <em>Fill from n8n</em> gives a ready workflow for one of the systems Ziffr has a template for, with this Ziffr&rsquo;s address in it.</>}</li>
          {canKey && <li><strong>An AI assistant.</strong> {mcp ? <>Add Ziffr&rsquo;s MCP Server at <code className="fig break-all">{mcp}</code>, or</> : <>Connect it, and</>} ask it to record a number. <Link href="/settings/assistants" className="underline">Connected assistants</Link> shows how.</li>}
          {canKey && <li><strong>{canFeed ? "Keys." : "Your key."}</strong> {canFeed ? <>A system sends with a Feed Key (<Link href="/connectors/coming-in/feeds" className="underline">Feeds</Link>), a person&rsquo;s script with an Access Key (<Link href="/settings/keys" className="underline">Your Access Keys</Link>, scope &ldquo;Submit values&rdquo;).</> : <>Make an Access Key with the scope &ldquo;Submit values&rdquo; under <Link href="/settings/keys" className="underline">Your Access Keys</Link>. It sends as you, for the Metrics you submit to.</>}</li>}
          <li><strong>Check what happened.</strong> {canFeed ? <><Link href="/connectors/coming-in/feeds" className="underline">Feeds</Link> lists each key&rsquo;s recent calls and what was refused.</> : <>A Metric&rsquo;s History says who sent each value and through which Source.</>}</li>
        </ul>
      </section>
    </SubPage>
  );
}
