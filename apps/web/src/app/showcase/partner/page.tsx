// A Showcase Partner's screen (GLOSSARY: Showcase Partner, Showcase Builder, Showcase Admin, Showcase Key, Access Word; spec 0101
// ticket 13): the Partner's Showcases with the days they have left, one Showcase's Access Words and visits, the Keys by prefix and,
// for an Admin, the Partner's people. A Builder sees their own Keys and no people. Every read is the core's, for the signed-in
// person and the Partner the core finds them in; another Partner's rows are never asked for. No secret is drawn: an Access Word
// is shown once, when it is made.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { partnerPage, partnerSeatsOf, partnerShowcaseDetail, type PartnerShowcaseDetail, type PartnerShowcaseRow } from "@ziffr/core/showcase-partner-page";
import { ShowcaseNotFound } from "@ziffr/core/showcase-service";
import { ShowcaseRefused } from "@ziffr/core/showcase-switch";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { partnerActor, partnerSession } from "@/lib/showcase-partner";
import { deleteShowcaseAction, extendShowcaseAction, makeWordAction, revokeKeyAction, revokeWordAction } from "./actions";
import { PartnerForm } from "./partner-form";

export const dynamic = "force-dynamic";
/** Not for a search engine. */
export const metadata: Metadata = { title: "Showcases", robots: { index: false, follow: false } };

const day = (iso: string | null) => (iso ? iso.slice(0, 10) : "never");
const LEFT = (d: number) => (d <= 0 ? "ended" : d === 1 ? "1 day left" : `${d} days left`);
const FIELD = "block text-sm";
const LABEL = "mb-1 block font-medium";

/** A titled block of the page. */
function Block({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-[length:var(--text-lg)]">{title}</h2>
      {note && <p className="mt-1 max-w-[62ch] text-sm text-muted-foreground">{note}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** One row of a list: a title, its facts beneath and what can be done, wrapped so nothing runs sideways at 320 wide. */
function Item({ title, facts, children }: { title: React.ReactNode; facts: string; children?: React.ReactNode }) {
  return (
    <li className="rounded-[var(--radius-card)] border border-border p-3">
      <p className="font-medium [overflow-wrap:anywhere]">{title}</p>
      <p className="mt-0.5 text-sm text-muted-foreground [overflow-wrap:anywhere]">{facts}</p>
      {children && <div className="mt-2 flex flex-wrap items-start gap-2">{children}</div>}
    </li>
  );
}

/** What one chosen Showcase has: Access Words, a way to make one, visit counts, and extend or delete. */
function Detail({ partner, row, detail }: { partner: string; row: PartnerShowcaseRow; detail: PartnerShowcaseDetail }) {
  const name = row.name;
  const { visits } = detail;
  const counts = (o: Record<string, number>) => Object.entries(o).map(([k, n]) => `${k} ${n}`).join(", ") || "none";
  return (
    <div className="mt-3 space-y-6 rounded-[var(--radius-card)] border border-border p-3">
      <div className="flex flex-wrap gap-3">
        <PartnerForm action={extendShowcaseAction} partner={partner} hidden={{ name }} label="Extend by 30 days" />
        <details className="min-w-0">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm md:min-h-8">Delete this Showcase</summary>
          <p className="mb-2 max-w-[62ch] text-sm text-muted-foreground">Takes away its record, its words and its visit log. It is refused while its companies still stand: take them down from your folder first.</p>
          <PartnerForm action={deleteShowcaseAction} partner={partner} hidden={{ name }} label="Delete for good" danger />
        </details>
      </div>
      <div>
        <h3 className="font-medium">Access Words</h3>
        {detail.words.length === 0 ? <p className="mt-1 text-sm text-muted-foreground">None yet.</p> : (
          <ul className="mt-2 space-y-2">
            {detail.words.map((w) => (
              <Item key={w.id} title={w.label} facts={`${w.revoked ? "Revoked" : `Ends ${day(w.expiresAt)}`} · ${w.lookupTag ? `tag ${w.lookupTag} · ` : ""}opens ${w.person} · last used ${day(w.lastUsedAt)} · ${w.uses} ${w.uses === 1 ? "use" : "uses"}`}>
                {!w.revoked && <PartnerForm action={revokeWordAction} partner={partner} hidden={{ name, id: w.id }} label="Revoke" danger />}
              </Item>
            ))}
          </ul>
        )}
        <div className="mt-3">
          <PartnerForm action={makeWordAction} partner={partner} hidden={{ name }} label="Make an Access Word">
            <label className={FIELD}><span className={LABEL}>Who it opens (their id in the Showcase File)</span><Input name="person" required maxLength={40} autoCapitalize="none" autoCorrect="off" spellCheck={false} className="text-base" /></label>
            <label className={FIELD}><span className={LABEL}>Label (for your own records)</span><Input name="label" required maxLength={80} className="text-base" /></label>
            <label className={FIELD}><span className={LABEL}>Days it works (optional)</span><Input name="days" type="number" inputMode="numeric" min={1} max={365} className="text-base" /></label>
            <label className={FIELD}><span className={LABEL}>Lookup tag (optional, no @)</span><Input name="lookupTag" maxLength={60} autoCapitalize="none" className="text-base" /></label>
          </PartnerForm>
        </div>
      </div>
      <div>
        <h3 className="font-medium">Visits</h3>
        <p className="mt-1 text-sm text-muted-foreground">{visits.total} in the last 90 days, last opened {day(visits.lastOpenedAt)}. Devices: {counts(visits.byDevice)}. Pages opened: {counts(visits.areas)}.</p>
        {visits.latest.length > 0 && (
          <ul className="mt-2 space-y-2">
            {visits.latest.map((v, i) => <Item key={i} title={v.label} facts={`${v.openedAt.slice(0, 16).replace("T", " ")} · as ${v.startedAs} · ${v.device} · ${v.minutes} min`} />)}
          </ul>
        )}
      </div>
    </div>
  );
}

/** The page. */
export default async function PartnerScreen({ searchParams }: { searchParams: Promise<{ partner?: string; showcase?: string }> }) {
  const q = await searchParams;
  const me = await partnerActor(null);
  if (!me) redirect("/login?next=/showcase/partner");
  // A Partner session has one Partner only; a signed-in person has all of theirs.
  const seats = (await partnerSeatsOf(me).catch(() => [])).filter((s) => !me.partnerId || s.partner.id === me.partnerId);
  const seat = seats.find((s) => s.partner.id === q.partner) ?? seats[0];
  // Anyone who is no Partner's person is told nothing about Showcases here.
  if (!seat) notFound();
  const actor = (await partnerActor(seat.partner.id))!;
  let page;
  try {
    page = await partnerPage(actor);
  } catch (e) {
    if (e instanceof ShowcaseRefused) return <PageHeader title="Showcases" sub={e.message} keepOnPhone />;
    throw e;
  }
  const chosen = page.showcases.find((s) => s.name === q.showcase);
  const detail = chosen ? await partnerShowcaseDetail(actor, chosen.name).catch((e) => { if (e instanceof ShowcaseNotFound) return null; throw e; }) : null;
  const here = (extra: Record<string, string>) => `/showcase/partner?${new URLSearchParams({ ...(seats.length > 1 ? { partner: seat.partner.id } : {}), ...extra })}`;
  const id = seat.partner.id;
  const session = Boolean(await partnerSession());
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6">
      <PageHeader title={`Showcases of ${page.partner.name}`} sub={`${page.showcases.length} of ${page.partner.maxShowcases} Showcases. You are ${page.isAdmin ? "a Showcase Admin" : "a Showcase Builder"} here.`} keepOnPhone />
      {session && (
        <form method="post" action="/showcase/partner/leave" className="mb-4">
          <Button type="submit" variant="outline" className="min-h-11 md:min-h-8">Sign out</Button>
        </form>
      )}
      {seats.length > 1 && (
        <p className="mb-4 flex flex-wrap gap-2 text-sm">{seats.map((s) => <Link key={s.partner.id} href={`/showcase/partner?partner=${s.partner.id}`} className="inline-flex min-h-11 items-center underline underline-offset-2 md:min-h-8">{s.partner.name}</Link>)}</p>
      )}
      <Block title="Your Showcases" note="Build and change them from your folder with the Showcase command, or upload a file here. You see how long each lasts and who has opened it.">
        <p className="mb-3 text-sm"><Link href={`/showcase/partner/upload${seats.length > 1 ? `?partner=${seat.partner.id}` : ""}`} className="inline-flex min-h-11 items-center underline underline-offset-2 md:min-h-8">Upload a Showcase File</Link></p>
        {page.showcases.length === 0 ? <p className="text-sm text-muted-foreground">None yet.</p> : (
          <ul className="space-y-3">
            {page.showcases.map((s) => (
              <Item key={s.name} title={s.name} facts={`${s.state} · ${LEFT(s.daysLeft)} (ends ${day(s.expiresAt)})${s.attention ? ` · ${s.attention}` : ""}${s.warning ? ` · ${s.warning}` : ""}`}>
                <Link href={here(chosen?.name === s.name ? {} : { showcase: s.name })} className="inline-flex min-h-11 items-center text-sm underline underline-offset-2 md:min-h-8">{chosen?.name === s.name ? "Close" : "Words, visits and more"}</Link>
                {chosen?.name === s.name && detail && <div className="basis-full"><Detail partner={id} row={s} detail={detail} /></div>}
              </Item>
            ))}
          </ul>
        )}
      </Block>
      <Block title="Showcase Keys" note={actor.viaSession ? "Keys are not listed when you came by a sign-in link." : page.isAdmin ? "Every Key of this Partner, by its first characters. The secret is shown once, when a Key is made, and nowhere else." : "Your own Keys, by their first characters. The secret is shown once, when a Key is made."}>
        {page.keys.length === 0 ? (!actor.viaSession && <p className="text-sm text-muted-foreground">No Keys yet.</p>) : (
          <ul className="space-y-3">
            {page.keys.map((k) => (
              <Item key={k.id} title={`${k.name} (zsk_${k.prefix}…)`} facts={`${k.person}${k.mine ? " (you)" : ""} · ${k.scopes.join(", ")}${k.limited ? " · one Showcase" : ""} · ${k.revoked ? "revoked" : `ends ${day(k.expiresAt)}`} · last used ${day(k.lastUsedAt)}`}>
                {!k.revoked && <PartnerForm action={revokeKeyAction} partner={id} hidden={{ id: k.id }} label="Revoke" danger />}
              </Item>
            ))}
          </ul>
        )}
      </Block>
      {page.people && (
        <Block title="People" note="Showcase Admins and Showcase Builders of this Partner. They sign in with their own address.">
          <ul className="space-y-3">{page.people.map((p, i) => <Item key={i} title={p.name} facts={p.role === "admin" ? "Showcase Admin" : "Showcase Builder"} />)}</ul>
        </Block>
      )}
    </div>
  );
}
