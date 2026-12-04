"use client";
// Release Lists, the Owner's screen (spec 0081, GLOSSARY: Release List, Release, Publisher Domain): the domain, the lists with
// their Metrics and Releases, publishing with a reason, and the notices' status in plain words. Everything shown was chosen
// by the page for this Owner; every button calls an action that the core checks again.
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy } from "lucide-react";
import type { PublisherDomainView, ReleaseListDetail, RecipientView, ReleaseNoticeStatus, ReleaseView } from "@ziffr/ee-release-lists";
import { SettingsSection } from "@/components/page-templates";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useConfirm } from "@/components/confirm-dialog";
import { shown, unwrap } from "@/lib/action-error";
import { formatNumber } from "@ziffr/core/format";
import { addMetric, checkDomain, eraseRecipient, hideEverything, invite, makeList, previewAddMetric, publish, releaseDomain, revokeAccess, sendNoticesAgain, setReminder, startDomain, withdraw } from "./actions";
import { PhoneAwareLink } from "@/components/phone-menu";

type Pick = { id: number; name: string };
type Run = (f: () => Promise<unknown>, ok?: string) => void;

/** The number as the Owner published it, with its unit, written by the shared figure formatter (the Recipient page also writes its numbers with it). */
const shownValue = (r: ReleaseView) => `${formatNumber(r.value, r.decimals, "1,234.5")}${r.unit ? ` ${r.unit}` : ""}`;

/** A date that never breaks across two lines. */
const Day = ({ at }: { at: string }) => <span className="whitespace-nowrap">{at.slice(0, 10)}</span>;

/** What happened to the notices of one Release, in words. `lookup` is set when the last try could not look up the domain's record. */
function noticeWords(s: ReleaseNoticeStatus, lookup: boolean): string {
  if (s.lapsed === "access") return "Nobody was told: your plan no longer includes Release Lists.";
  const waitingToSignIn = s.unsignedIn > 0 ? `${s.unsignedIn} waiting for the Recipient to sign in` : "";
  if (s.lapsed === "domain") return s.sent > 0 ? `${s.sent} told. Your domain is not verified now, so nobody else will be told.` : "Nobody was told: your domain is no longer verified. Check it under Your domain.";
  if (lookup) return `${s.sent > 0 ? `${s.sent} told. ` : ""}Your domain's record could not be looked up just now, so nobody else was told. Try again in a few minutes.`;
  const parts = [s.sent > 0 || (s.waiting === 0 && s.failed === 0 && !waitingToSignIn) ? `${s.sent} told` : "", s.waiting > 0 ? `${s.waiting} not told yet` : "", s.failed > 0 ? `${s.failed} failed` : "", waitingToSignIn].filter(Boolean);
  // This line is all a reloaded page has: the "could not be looked up" reason lives only in the browser that tried, so the way on is named here.
  return `${parts.join(", ")}.${s.waiting > 0 ? " If this keeps happening, press Tell the others again or check your domain." : ""}`;
}

/** What a send said, for the toast; null when it went out as it should (the counts are then the toast). */
function lapseWords(l: "access" | "domain" | "lookup"): string {
  if (l === "lookup") return "Your domain's record could not be looked up just now";
  if (l === "domain") return "Your domain is not verified now";
  return "Your plan no longer includes Release Lists";
}

/** The whole screen: domain, then lists. `on` says whether Feature Access allows new claims, lists, Metrics and Releases. */
export function ReleaseListsScreen({ on, domain, lists, statuses, recipients, metrics }: { on: boolean; domain: PublisherDomainView | null; lists: ReleaseListDetail[]; statuses: Record<string, ReleaseNoticeStatus>; recipients: Record<string, RecipientView[]>; metrics: Pick[] }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  // The claim lives here: the lists need to know whether the domain is verified, and a live check may un-verify it behind the page's back.
  const [claim, setClaim] = useState<PublisherDomainView | null>(domain);
  useEffect(() => setClaim(domain), [domain]);
  // A refusal may have changed what the page shows (a domain found un-verified), so the page is read again.
  const run: Run = (f, ok) => start(async () => { try { unwrap(await f()); if (ok) toast.success(ok); } catch (err) { toast.error("Not done", { description: shown(err) }); router.refresh(); } });
  return (
    <>
      {!on && <Alert role="note" className="text-sm">Release Lists are not part of your plan. You can read what you published and withdraw a Release, but not publish new ones.</Alert>}
      <DomainSection on={on} claim={claim} setClaim={setClaim} pending={pending} start={start} run={run} />
      <ListsSection on={on} domainVerified={!!claim?.verified} lists={lists} statuses={statuses} recipients={recipients} metrics={metrics} pending={pending} run={run} />
    </>
  );
}

function DomainSection({ on, claim, setClaim, pending, start, run }: { on: boolean; claim: PublisherDomainView | null; setClaim: (c: PublisherDomainView | null) => void; pending: boolean; start: (f: () => Promise<void>) => void; run: Run }) {
  const [text, setText] = useState("");
  const [said, setSaid] = useState<string | null>(null);
  // The answer to "Use another domain" (a name that is not a public domain), shown under the field it is about, not under Check now.
  const [fieldSaid, setFieldSaid] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  const copy = (value: string) => { navigator.clipboard?.writeText(value).then(() => toast.success("Copied"), () => toast.error("Not copied", { description: "Select the text and copy it." })); };
  const go = (f: () => Promise<void>, onError: (m: string) => void = setSaid) => start(async () => { try { await f(); } catch (err) { onError(shown(err)); } });
  const check = () => go(async () => {
    const r = unwrap(await checkDomain());
    setSaid(r.message);
    if (r.verified) { if (claim) setClaim({ ...claim, verified: true, record: null }); }
    else if (claim) setClaim({ ...claim, verified: false, verifiedAt: null, record: r.record ?? claim.record });
  });
  return (
    <SettingsSection
      title="Your domain"
      description="People you invite see numbers from your company's domain, so they know it is you. Add one record to your domain's settings to show it is yours. Your own sign-in address has to be on that domain."
    >
      {claim && (
        <p className="break-words text-sm">Domain: <strong>{claim.domain}</strong>. {claim.verified ? "Verified." : "Not verified yet."}</p>
      )}
      {claim?.verified && (
        <div className="space-y-2 text-sm">
          <p className="text-muted-foreground">Ziffr looks for your record again whenever you invite someone or tell people. If you removed it, or lost the domain, check here.</p>
          <Button type="button" variant="outline" className="h-11" disabled={pending} onClick={check}>Check now</Button>
        </div>
      )}
      {claim && !claim.verified && claim.record && (
        <div className="space-y-2 text-sm">
          <p>{claim.verifiedAt ? "Your domain's record is gone or has changed, so nobody can be invited or told until it is back. Put this record back where your domain's DNS is managed, then check:" : "Add this record where your domain's DNS is managed:"}</p>
          <p className="text-muted-foreground">Type: {claim.record.type}</p>
          <Field>
            <FieldLabel htmlFor="rl-record-name">Name</FieldLabel>
            <div className="flex gap-2"><Input id="rl-record-name" readOnly value={claim.record.name} onFocus={(e) => e.target.select()} className="font-mono" /><Button type="button" variant="outline" className="h-11 min-w-11" aria-label="Copy the name" onClick={() => copy(claim.record!.name)}><Copy aria-hidden /></Button></div>
          </Field>
          <Field>
            <FieldLabel htmlFor="rl-record-value">Value</FieldLabel>
            <div className="flex gap-2"><Input id="rl-record-value" readOnly value={claim.record.value} onFocus={(e) => e.target.select()} className="font-mono" /><Button type="button" variant="outline" className="h-11 min-w-11" aria-label="Copy the value" onClick={() => copy(claim.record!.value)}><Copy aria-hidden /></Button></div>
          </Field>
          <Button type="button" className="h-11" disabled={pending} onClick={check}>Check now</Button>
        </div>
      )}
      {said && <p role="status" className="text-sm text-muted-foreground">{said}</p>}
      {on && (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); setFieldSaid(null); go(async () => { const r = unwrap(await startDomain(text)); setClaim(r); setText(""); setSaid(null); }, setFieldSaid); }}>
          <Field>
            <FieldLabel htmlFor="rl-domain">{claim ? "Use another domain" : "Your company's domain"}</FieldLabel>
            <Input id="rl-domain" value={text} onChange={(e) => { setText(e.target.value); setFieldSaid(null); }} placeholder="example.com" maxLength={253} autoCapitalize="none" autoCorrect="off" spellCheck={false} className="h-11" aria-describedby={fieldSaid ? "rl-domain-said" : undefined} />
            {fieldSaid && <p id="rl-domain-said" role="alert" className="text-sm text-destructive">{fieldSaid}</p>}
          </Field>
          <Button type="submit" className="h-11" disabled={pending || !text.trim()}>{claim ? "Claim this domain instead" : "Claim domain"}</Button>
        </form>
      )}
      {claim && (
        <Button type="button" variant="outline" className="h-11 self-start" disabled={pending} onClick={async () => {
          if (await confirm({ title: "Release this domain?", description: "Nothing you published changes. To invite people again you verify a domain again.", confirmLabel: "Release domain" })) run(async () => { unwrap(await releaseDomain()); setClaim(null); setSaid(null); }, "Domain released");
        }}>Release the domain</Button>
      )}
      {dialog}
    </SettingsSection>
  );
}

function ListsSection({ on, domainVerified, lists, statuses, recipients, metrics, pending, run }: { on: boolean; domainVerified: boolean; lists: ReleaseListDetail[]; statuses: Record<string, ReleaseNoticeStatus>; recipients: Record<string, RecipientView[]>; metrics: Pick[]; pending: boolean; run: Run }) {
  const [name, setName] = useState("");
  return (
    <>
      {lists.length === 0 && <p className="text-sm text-muted-foreground">No lists yet.</p>}
      {lists.map((l) => <ListCard key={l.id} on={on} domainVerified={domainVerified} list={l} statuses={statuses} recipients={recipients[l.id] ?? []} metrics={metrics} pending={pending} run={run} />)}
      {on && (
        <form onSubmit={(e) => { e.preventDefault(); run(async () => { unwrap(await makeList(name)); setName(""); }, "List made"); }}>
          <SettingsSection title="New list" footer={<Button type="submit" className="h-11" disabled={pending || !name.trim()}>Make list</Button>}>
            <Field>
              <FieldLabel htmlFor="rl-list-name">Name</FieldLabel>
              <Input id="rl-list-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="e.g. Board numbers" className="h-11" />
            </Field>
          </SettingsSection>
        </form>
      )}
    </>
  );
}

function ListCard({ on: featureOn, domainVerified, list: l, statuses, recipients, metrics, pending, run }: { on: boolean; domainVerified: boolean; list: ReleaseListDetail; statuses: Record<string, ReleaseNoticeStatus>; recipients: RecipientView[]; metrics: Pick[]; pending: boolean; run: Run }) {
  // An ended list (its Owner was erased) publishes, adds and tells no more; it can still be read and a Release withdrawn.
  const on = featureOn && !l.ended;
  const inList = new Set(l.items.map((i) => i.metricId));
  const choices = metrics.filter((m) => !inList.has(m.id));
  const [pick, setPick] = useState("");
  const [ask, setAsk] = useState<{ metricId: number; who: string[] } | null>(null);
  const [reasons, setReasons] = useState<Record<number, string>>({});
  const [lookup, setLookup] = useState<Record<string, boolean>>({});
  const add = (metricId: number, confirmed: boolean) => run(async () => { unwrap(await addMetric(l.id, metricId, confirmed)); setAsk(null); setPick(""); }, "Metric added");
  return (
    <SettingsSection title={l.name} description={l.ended ? "This list has ended. Its Owner is gone, so it publishes and tells nobody. People who were given its numbers can still read them." : l.recipients.length ? `${l.recipients.length} ${l.recipients.length === 1 ? "person" : "people"} invited.` : undefined}>
      {l.items.length === 0 && (metrics.length === 0
        ? <p className="text-sm text-muted-foreground">No Metrics in this list yet. <PhoneAwareLink plain href="/metrics/new" className="underline">Create a Metric</PhoneAwareLink> first, then add it here.</p>
        : <p className="text-sm text-muted-foreground">No Metrics in this list yet. Add one below.</p>)}
      <ul className="divide-y divide-border">
        {l.items.map((i) => (
          <li key={i.metricId} className="space-y-2 py-3 first:pt-0">
            <p className="break-words font-medium">{i.name}</p>
            <p className="text-sm text-muted-foreground">{i.latest ? <>Latest Release: {shownValue(i.latest)} for <Day at={i.latest.periodStart} />, published <Day at={i.latest.publishedAt} />.</> : "Not released yet."}</p>
            {on && (
              <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); run(async () => { const r = unwrap(await publish(l.id, i.metricId, reasons[i.metricId] ?? "")); setReasons({ ...reasons, [i.metricId]: "" });
                if (r.unchanged) { toast.message("Nothing changed since the last Release", { description: "This number and period are the same as the latest Release, so nothing new was published and nobody was told." }); return; }
                if (r.notices?.lapsed) { if (r.notices.lapsed === "lookup") setLookup((x) => ({ ...x, [r.id]: true })); toast.message("Published, nobody told", { description: `${lapseWords(r.notices.lapsed)}. See the status below.` }); }
                else toast.success("Release published"); }); }}>
                <label className="sr-only" htmlFor={`rl-reason-${l.id}-${i.metricId}`}>Why is this number new or changed?</label>
                <Input id={`rl-reason-${l.id}-${i.metricId}`} value={reasons[i.metricId] ?? ""} onChange={(e) => setReasons({ ...reasons, [i.metricId]: e.target.value })} placeholder="Why is this number new or changed?" maxLength={500} className="h-11 sm:flex-1" />
                <Button type="submit" className="h-11" disabled={pending || !(reasons[i.metricId] ?? "").trim()}>Publish and tell people</Button>
              </form>
            )}
          </li>
        ))}
      </ul>
      {on && choices.length > 0 && (
        <div className="space-y-2">
          <Field>
            <FieldLabel htmlFor={`rl-add-${l.id}`}>Add a Metric</FieldLabel>
            <NativeSelect className="w-full" id={`rl-add-${l.id}`} value={pick} onChange={(e) => { setPick(e.target.value); setAsk(null); }}>
              <option value="">Choose a Metric</option>
              {choices.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </NativeSelect>
          </Field>
          {pick && !ask && (
            <Button type="button" variant="outline" className="h-11" disabled={pending} onClick={() => run(async () => {
              const p = unwrap(await previewAddMetric(l.id, Number(pick)));
              if (p.recipients.length > 0) setAsk({ metricId: Number(pick), who: p.recipients });
              else { unwrap(await addMetric(l.id, Number(pick), false)); setPick(""); }
            })}>Add to this list</Button>
          )}
          {ask && (
            <Alert role="status" className="space-y-2 text-sm">
              <p>Adding this Metric lets these people see it: {ask.who.join(", ")}.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" className="h-11" disabled={pending} onClick={() => add(ask.metricId, true)}>Yes, add it</Button>
                <Button type="button" variant="ghost" className="h-11" onClick={() => setAsk(null)}>Cancel</Button>
              </div>
            </Alert>
          )}
        </div>
      )}
      {!l.ended && (
        <Field>
          <FieldLabel htmlFor={`rl-remind-${l.id}`}>Remind me to publish</FieldLabel>
          <NativeSelect className="w-full" id={`rl-remind-${l.id}`} value={l.remindEvery ?? ""} disabled={pending} onChange={(e) => run(async () => { const v = e.target.value === "" ? null : e.target.value; unwrap(await setReminder(l.id, v, Math.min(l.remindDays, v === "week" ? 4 : 20))); }, "Reminder saved")}>
            <option value="">Off</option>
            {featureOn && <option value="week">Every week</option>}
            {featureOn && <option value="month">Every month</option>}
            {featureOn && <option value="quarter">Every quarter</option>}
            {featureOn && <option value="half">Every half year</option>}
            {featureOn && <option value="year">Every year</option>}
          </NativeSelect>
          {l.remindEvery && (
            <>
              <FieldLabel htmlFor={`rl-remind-days-${l.id}`}>Working days after the period ends</FieldLabel>
              <NativeSelect className="w-full" id={`rl-remind-days-${l.id}`} value={String(l.remindDays)} disabled={pending} onChange={(e) => run(async () => { unwrap(await setReminder(l.id, l.remindEvery, Number(e.target.value))); }, "Reminder saved")}>
                {Array.from({ length: (l.remindEvery === "week" ? 4 : 20) + 1 }, (_, n) => <option key={n} value={n}>{n === 0 ? "0 (the day after it ends)" : n}</option>)}
              </NativeSelect>
            </>
          )}
          <p className="text-sm text-muted-foreground">Ziffr emails you after the period ends if some Metrics have new values. It publishes nothing and tells nobody on the list.</p>
        </Field>
      )}
      <Recipients on={on} domainVerified={domainVerified} hasMetrics={l.items.length > 0} list={l} recipients={recipients} pending={pending} run={run} />
      <Releases list={l} statuses={statuses} lookup={lookup} setLookup={setLookup} pending={pending} run={run} on={on} />
    </SettingsSection>
  );
}

type Lookup = Record<string, boolean>;

/** The Releases of a list grouped by Metric, the latest first; only the latest Release of a Metric can be told again or withdrawn, the older ones are collapsed. */
function Releases({ list: l, statuses, lookup, setLookup, pending, run, on }: { list: ReleaseListDetail; statuses: Record<string, ReleaseNoticeStatus>; lookup: Lookup; setLookup: (f: (x: Lookup) => Lookup) => void; pending: boolean; run: Run; on: boolean }) {
  const [why, setWhy] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(null);
  if (l.releases.length === 0) return null;
  const groups = new Map<string, ReleaseView[]>();
  for (const r of l.releases) groups.set(String(r.metricId ?? `name:${r.metricName}`), [...(groups.get(String(r.metricId ?? `name:${r.metricName}`)) ?? []), r]);
  const ordered = [...groups.values()].map((g) => g.sort((a, b) => b.version - a.version)).sort((a, b) => b[0].publishedAt.localeCompare(a[0].publishedAt));
  const older = (r: ReleaseView) => (
    <li key={r.id} className="space-y-1 py-3">
      <p className="break-words">Version {r.version}: {shownValue(r)} for <Day at={r.periodStart} /></p>
      <p className="break-words text-muted-foreground">Published <Day at={r.publishedAt} />. Reason: {r.reason}{r.withdrawn ? <> Withdrawn <Day at={r.withdrawn.at} />: {r.withdrawn.reason}</> : null}</p>
    </li>
  );
  const latest = (r: ReleaseView) => {
    const s = statuses[r.id];
    return (
      <div className="space-y-1">
        <p className="break-words"><strong>{r.metricName}</strong>, version {r.version}: {shownValue(r)} for <Day at={r.periodStart} /></p>
        <p className="break-words text-muted-foreground">Published <Day at={r.publishedAt} />. Reason: {r.reason}</p>
        {r.withdrawn ? <p className="break-words text-muted-foreground">Withdrawn <Day at={r.withdrawn.at} />: {r.withdrawn.reason}</p> : (
          <>
            {s && <p role="status">{noticeWords(s, !!lookup[r.id])}</p>}
            <div className="flex flex-wrap gap-2">
              {on && s && s.waiting > 0 && !s.lapsed && <Button type="button" variant="outline" className="h-11" disabled={pending} onClick={() => run(async () => {
                const n = unwrap(await sendNoticesAgain(r.id));
                setLookup((x) => ({ ...x, [r.id]: n.lapsed === "lookup" }));
                if (n.lapsed) toast.error(lapseWords(n.lapsed), { description: n.lapsed === "lookup" ? "Nobody was told. Try again in a few minutes." : "Nobody was told." });
                else toast.message([`${n.sent} told`, s.unsignedIn > 0 ? `${s.unsignedIn} waiting to sign in` : "", n.held > 0 ? `${n.held} held` : ""].filter(Boolean).join(", "));
              })}>Tell the others again</Button>}
              <Button type="button" variant="outline" className="h-11" onClick={() => setOpen(open === r.id ? null : r.id)}>Withdraw</Button>
            </div>
            {open === r.id && (
              <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); run(async () => { unwrap(await withdraw(r.id, why[r.id] ?? "")); setOpen(null); }, "Release withdrawn"); }}>
                <label className="sr-only" htmlFor={`rl-why-${r.id}`}>Why is it withdrawn?</label>
                <Input id={`rl-why-${r.id}`} value={why[r.id] ?? ""} onChange={(e) => setWhy({ ...why, [r.id]: e.target.value })} placeholder="Why is it withdrawn?" maxLength={500} className="h-11 sm:flex-1" />
                <Button type="submit" className="h-11" disabled={pending || !(why[r.id] ?? "").trim()}>Withdraw this Release</Button>
              </form>
            )}
          </>
        )}
      </div>
    );
  };
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">Releases</h3>
      <ul className="divide-y divide-border text-sm">
        {ordered.map(([r, ...rest]) => (
          <li key={r.id} className="space-y-2 py-3 first:pt-0">
            {latest(r)}
            {rest.length > 0 && (
              <details>
                <summary className="min-h-11 cursor-pointer py-2 text-muted-foreground">Earlier Releases ({rest.length})</summary>
                <ul className="divide-y divide-border">{rest.map(older)}</ul>
              </details>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A Recipient's state in the Owner's words. */
function statusWords(r: RecipientView): string {
  if (r.status === "pending") return "Invited, has not signed in yet";
  if (r.status === "active") return "Signed in";
  return r.hidden ? "Access ended, everything hidden" : "Access ended, keeps what was published until then";
}

/** The Recipients of one list: invite, and for each one revoke, hide and erase. Inviting is offered only while the plan allows it. */
function Recipients({ on, domainVerified, hasMetrics, list: l, recipients, pending, run }: { on: boolean; domainVerified: boolean; hasMetrics: boolean; list: ReleaseListDetail; recipients: RecipientView[]; pending: boolean; run: Run }) {
  const [email, setEmail] = useState("");
  const [said, setSaid] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [hideNow, setHideNow] = useState(false);
  const { confirm, dialog } = useConfirm();
  const canInvite = domainVerified && hasMetrics;
  const inviteNow = () => run(async () => {
    const r = await invite(l.id, email);
    const sent = unwrap(r).sent;
    setEmail("");
    setSaid(sent ? "Invited. The invitation email was sent." : "The invitation was saved but no email went out. Share the link to /r yourself.");
  });
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">Recipients</h3>
      {recipients.length === 0 && <p className="text-sm text-muted-foreground">Nobody is invited to this list yet.</p>}
      <ul className="divide-y divide-border text-sm">
        {recipients.map((r) => (
          <li key={r.id} className="space-y-1 py-3 first:pt-0">
            <p className="break-words font-medium">{r.email || "Address not shown"}</p>
            <p className="break-words text-muted-foreground">{statusWords(r)}. Invited <Day at={r.invitedAt} />. {r.invitationSent ? "Invitation email sent." : "No invitation email went out."}{r.confirmations > 0 ? ` Confirmed ${r.confirmations} ${r.confirmations === 1 ? "number" : "numbers"}.` : ""}</p>
            <div className="flex flex-wrap gap-2">
              {r.status !== "revoked" && <Button type="button" variant="outline" className="h-11" disabled={pending} onClick={() => { setAsking(asking === r.id ? null : r.id); setHideNow(false); }}>Revoke access</Button>}
              {r.status === "revoked" && !r.hidden && <Button type="button" variant="outline" className="h-11" disabled={pending} onClick={async () => {
                if (await confirm({ title: "Hide everything from this Recipient?", description: "They lose what they could still see, at once. This cannot be undone.", confirmLabel: "Hide everything now" })) run(async () => unwrap(await hideEverything(r.id)), "Hidden");
              }}>Hide everything now</Button>}
              <Button type="button" variant="outline" className="h-11" disabled={pending} onClick={async () => {
                if (await confirm({ title: "Erase this Recipient's data?", description: "Their address and their confirmations are deleted from all your lists in this Workspace, and all their access ends. This cannot be undone.", confirmLabel: "Erase their data" })) run(async () => unwrap(await eraseRecipient(r.id)), "Data erased");
              }}>Erase this Recipient&rsquo;s data</Button>
            </div>
            {asking === r.id && (
              <Alert role="status" className="space-y-2 text-sm">
                <p>This ends their access. They keep what was published up to now, unless you hide it.</p>
                <label className="flex min-h-11 items-center gap-2"><Checkbox checked={hideNow} onCheckedChange={(v) => setHideNow(v === true)} />Also hide everything now</label>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" className="h-11" disabled={pending} onClick={() => run(async () => { unwrap(await revokeAccess(r.id, hideNow)); setAsking(null); }, "Access ended")}>Yes, revoke access</Button>
                  <Button type="button" variant="ghost" className="h-11" onClick={() => setAsking(null)}>Cancel</Button>
                </div>
              </Alert>
            )}
          </li>
        ))}
      </ul>
      {on && !domainVerified && <p className="text-sm text-muted-foreground">Verify your company&rsquo;s domain first (under Your domain, above). Nobody can be invited before that.</p>}
      {on && domainVerified && !hasMetrics && <p className="text-sm text-muted-foreground">Add a Metric to this list first. Publishing needs one, and so does inviting.</p>}
      {on && (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); inviteNow(); }}>
          <Field>
            <FieldLabel htmlFor={`rl-invite-${l.id}`}>Invite one email address</FieldLabel>
            <Input id={`rl-invite-${l.id}`} type="email" value={email} onChange={(e) => { setEmail(e.target.value); setSaid(null); }} maxLength={254} placeholder="name@company.com" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="h-11" disabled={!canInvite} />
          </Field>
          <Button type="submit" className="h-11" disabled={pending || !canInvite || !email.trim()}>Invite</Button>
        </form>
      )}
      {said && <p role="status" className="text-sm text-muted-foreground">{said}</p>}
      {dialog}
    </div>
  );
}
