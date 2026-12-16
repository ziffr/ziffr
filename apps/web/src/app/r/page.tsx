// The Recipient reader (spec 0081, GLOSSARY: Recipient, Release): what an Owner released to the signed-in address, read only,
// with a button to confirm a number. Without a session it asks for a sign-in link. Never cached, never listed. It shows the
// words the Owner published and nothing of the Metrics behind them, and nothing of any other Recipient.
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { listImportLinks, recipientFromSession, recipientLists } from "@ziffr/ee-release-lists";
import { AskForLink, ConfirmButton, LeaveButton, SpreadsheetLinks } from "./reader";

export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

/** The reader's page: the lists of the signed-in address, or the form that asks for a link. */
export default async function RecipientReaderPage() {
  const actor = await recipientFromSession((await cookies()).get("zr_session")?.value);
  if (!actor) {
    return (
      <main className="layout-public flex min-h-dvh flex-col justify-center gap-4 p-4 sm:p-6">
        <h1 className="text-xl font-semibold">Numbers shared with you</h1>
        <p className="text-sm text-muted-foreground">Enter the address you were invited with. We send a link that works once, in this browser.</p>
        <AskForLink />
      </main>
    );
  }
  const lists = await recipientLists(actor);
  const links = await listImportLinks(actor);
  return (
    <main className="layout-reading mx-auto flex min-h-dvh flex-col gap-6 p-4 sm:p-6">
      <h1 className="text-xl font-semibold">Numbers shared with you</h1>
      {lists.length === 0 && <p className="text-sm text-muted-foreground">Nothing is shared with you now.</p>}
      {lists.map((l) => (
        <section key={l.id} className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{l.name}</h2>
          {l.from && <p className="text-sm text-muted-foreground">From {l.from}</p>}
          {l.ended && <p className="text-sm text-muted-foreground">This list has ended. Nothing new will be released on it.</p>}
          {l.frozenAt && <p className="text-sm text-muted-foreground">Your access ended on <span className="whitespace-nowrap">{new Date(l.frozenAt).toISOString().slice(0, 10)}</span>. This is what you could see until then.</p>}
          {l.numbers.length === 0 && !l.frozenAt && !l.ended && <p className="rounded-lg border p-3 text-sm text-muted-foreground">Nothing has been released on this list yet. New numbers show here when {l.from ?? "the sender"} releases them.</p>}
          {l.numbers.map((n) => (
            <article key={n.name} className="flex flex-col gap-2 rounded-lg border p-3">
              <h3 className="text-base font-medium">{n.name}</h3>
              {n.current ? (
                <>
                  <p className="text-2xl font-semibold tabular-nums">{n.current.value.toLocaleString("en-US", { minimumFractionDigits: n.current.decimals, maximumFractionDigits: n.current.decimals })} <span className="text-base font-normal text-muted-foreground">{n.current.unit}</span></p>
                  <p className="text-sm text-muted-foreground">Period starting <span className="whitespace-nowrap">{n.current.periodStart}</span>, released <span className="whitespace-nowrap">{new Date(n.current.publishedAt).toISOString().slice(0, 10)}</span> (version {n.current.version}). {n.current.reason}</p>
                  {n.current.confirmedAt ? <p className="text-sm">You confirmed this on <span className="whitespace-nowrap">{new Date(n.current.confirmedAt).toISOString().slice(0, 10)}</span>.</p> : n.canConfirm ? <ConfirmButton releaseId={n.current.id} /> : null}
                </>
              ) : <p className="text-sm text-muted-foreground">This number was withdrawn.</p>}
            </article>
          ))}
          {(!l.frozenAt || links.some((k) => k.listId === l.id)) && <SpreadsheetLinks listId={l.id} ended={l.ended} canMake={!l.frozenAt} links={links.filter((k) => k.listId === l.id).map((k) => ({ id: k.id, mode: k.mode, madeOn: k.createdAt.slice(0, 10), lastRead: k.lastReadAt?.slice(0, 10) ?? null, reader: k.lastReader }))} />}
        </section>
      ))}
      <LeaveButton />
    </main>
  );
}
