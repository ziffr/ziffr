import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { feedProposalFingerprint, viewFeedProposal } from "@ziffr/core/feed-proposals";
import { signInIsRecent } from "@ziffr/core/admin-session-rules";
import { signInAgainForFeedProposal } from "@/app/auth-actions";
import { FeedProposalButtons } from "@/components/feed-proposal-buttons";
import { PageHeader } from "@/components/page-header";
import { PendingButton } from "@/components/pending-button";
import { sessionSignedInAt } from "@/lib/sign-in-time";
import { currentActor } from "@/lib/viewer";

// Never cached: it shows what would be made right now, and only to the person who proposed it.
export const dynamic = "force-dynamic";

const CLOSED = {
  claimed: "Your stack helper has collected the key. The Feed is set up.",
  declined: "You declined this. Nothing was made.",
  expired: "This proposal ran out after 7 days. Ask your assistant to propose it again.",
} as const;

/** Where the proposer looks at a proposed Feed and confirms or declines it (GLOSSARY: Feed Proposal, spec 0142). */
export default async function FeedProposalPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await currentActor();
  const id = Number((await params).id);
  // Only the person who proposed it; anyone else, and anything missing, is the same "not found".
  const p = Number.isSafeInteger(id) && id > 0 ? await viewFeedProposal(actor, id).catch(() => null) : null;
  if (!p) notFound();
  const live = p.status === "open" || p.status === "confirmed";
  // A claimed one can be handed over again once its key is revoked (a lost answer), until it would have run out.
  const again = p.status === "claimed" && new Date(p.expiresAt) > new Date();
  const stale = (live || again) && !signInIsRecent({ signedInAt: await sessionSignedInAt() });
  const fact = (term: string, value: ReactNode) => (
    <div className="grid gap-0.5 sm:grid-cols-[11rem_1fr]"><dt className="text-muted-foreground">{term}</dt><dd className="min-w-0 break-words">{value}</dd></div>
  );
  return (
    <div className="layout-reading">
      <PageHeader title={p.feed.isNew ? "Make a new Feed?" : "Connect to a Feed?"} keepOnPhone sub="Your assistant proposed this. Nothing is made until you confirm here." />
      <div className="stock space-y-4 rounded-[var(--radius-card)] p-5">
        {live && <p className="text-sm font-semibold">This lets a program write values to these Metrics.</p>}
        <dl className="space-y-2 text-sm">
          {fact("Workspace", p.workspace)}
          {fact("Proposed by", p.proposedBy)}
          {fact(p.feed.isNew ? "New Feed (your assistant's words)" : "Existing Feed", p.feed.name)}
          {fact("Schedule", p.schedule)}
          {fact("Template", p.template)}
          {p.sheet.map((s) => <div key={s.label}>{fact(`${s.label} (your assistant's words)`, s.value)}</div>)}
          {fact("Key ends on", p.keyExpiresOn)}
        </dl>
        <div>
          <h2 className="mb-2 text-sm font-semibold">Metrics</h2>
          <ul className="space-y-2 text-sm">
            {p.metrics.map((m) => (
              <li key={m.id} className="min-w-0 break-words rounded-[var(--radius-card)] border border-[var(--border)] p-3">
                <p className="font-medium">{m.name}</p>
                {m.figure && <p className="text-muted-foreground">Takes: {m.figure}</p>}
                <p className="text-muted-foreground">Now submitted by: {m.submitters.length ? m.submitters.join(", ") : "nobody"}</p>
              </li>
            ))}
          </ul>
        </div>
        {p.alsoWrites.length > 0 && (
          <div>
            <h2 className="mb-1 text-sm font-semibold">Also writable with the new key</h2>
            <p className="mb-2 text-sm text-muted-foreground">This Feed already submits to these Metrics, so its new key can write their values too.</p>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {p.alsoWrites.map((m) => <li key={m.id} className="break-words">{m.name}</li>)}
            </ul>
          </div>
        )}
        {!live && <p className="text-sm text-muted-foreground">{CLOSED[p.status as keyof typeof CLOSED]}</p>}
        {(live || again) && (stale ? (
          <form action={signInAgainForFeedProposal.bind(null, p.id)} className="flex flex-col items-start gap-2 text-sm">
            <p>Your sign-in is more than 8 hours old. Sign in again, then confirm here.</p>
            <PendingButton className="min-h-11 md:min-h-9">Sign in again</PendingButton>
          </form>
        )
          : <FeedProposalButtons id={p.id} status={p.status as "open" | "confirmed" | "claimed"} seen={feedProposalFingerprint(p)} problem={p.problem} />)}
      </div>
    </div>
  );
}
