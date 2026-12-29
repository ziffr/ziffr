// Usage in the workspace settings (spec 0031, ticket #364; GLOSSARY: Usage, View Count): what could be tidied, for
// Owners and Admins only. Counts and names of what they see, never who looked; nothing is archived by itself.
import Link from "next/link";
import { Forbidden } from "@ziffr/core/actor";
import { workspaceUsage, type UsageItem } from "@ziffr/core/usage-report";
import { retentionToParam, retentionWords } from "@ziffr/core/retention-words";
import { FormPage, SettingsSection } from "@/components/page-templates";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { usageSetUpCards } from "@ziffr/core/usage-set-up";
import { ArchiveSuggestions } from "./form";
import { UsageSetUp } from "./set-up";

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const rows = "divide-y divide-border text-sm";

/** One list: the name as a link, the reason beside it. */
function List({ title, empty, items, href }: { title: string; empty: string; items: UsageItem[]; href: (i: UsageItem) => string }) {
  return (
    <SettingsSection title={title}>
      {items.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : (
        <ul className={rows}>
          {items.map((i) => (
            <li key={i.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2 first:pt-0 last:pb-0">
              <Link href={href(i)} className="inline-flex min-h-11 items-center font-medium underline-offset-2 hover:underline md:min-h-0">{i.name}</Link>
              <span className="ml-auto text-xs text-muted-foreground">{i.why}</span>
            </li>
          ))}
        </ul>
      )}
    </SettingsSection>
  );
}

export default async function UsagePage() {
  const [actor, demo] = await Promise.all([currentActor(), isDemo()]);
  const sub = "What could be tidied up. Counts only: Ziffr never records who looked.";
  if (demo) return (<FormPage title="Usage" sub={sub}><p className="text-sm text-muted-foreground">The demo counts nothing, so it has no Usage.</p></FormPage>);
  let u;
  try {
    u = await workspaceUsage(actor);
  } catch (e) {
    if (!(e instanceof Forbidden)) throw e;
    return (<FormPage title="Usage" sub={sub}><p className="text-sm text-muted-foreground">Owners and Admins see Usage.</p></FormPage>);
  }
  const cards = await usageSetUpCards(actor);
  const metricHref = (i: { slug?: string }) => `/metrics/${i.slug}`;
  const counted = u.fillsInOn || !u.countingSince ? `Nothing is listed until ${u.unusedDays} days have been counted.` : null;
  return (
    <FormPage title="Usage" sub={sub}>
      {u.countingSince ? (
        <p className="text-sm">
          Counting since {day(u.countingSince)}.{u.fillsInOn ? ` Ziffr suggests nothing before ${u.unusedDays} days of counting: the lists of what is not opened fill in on ${day(u.fillsInOn)}.` : ""}
        </p>
      ) : <p className="text-sm">Ziffr has not counted anything yet. The lists of what is not opened fill in {u.unusedDays} days after it starts.</p>}

      {cards.map((c) => <UsageSetUp key={c.kind} card={c} />)}

      <List title={`Dashboards not opened for ${u.unusedDays} days`} empty={counted ?? "Every dashboard was opened."} items={u.notOpened.dashboards} href={(i) => `/dashboards/${i.id}`} />
      <List title={`Decks not opened for ${u.unusedDays} days`} empty={counted ?? "Every deck was opened."} items={u.notOpened.decks} href={(i) => `/decks/${i.id}`} />
      <List title={`Metrics not opened for ${u.unusedDays} days`} empty={counted ?? "Every Metric was opened, or is on a dashboard or deck that was."} items={u.notOpened.metrics} href={metricHref} />
      {u.suggested.length > 0 && (
        <SettingsSection title={`Archive these ${u.suggested.length} Metric${u.suggested.length === 1 ? "" : "s"}?`} description="Archived Metrics keep their values and history and can be brought back. Nothing is archived unless you do it here.">
          <ArchiveSuggestions items={u.suggested.map(({ id, name, why }) => ({ id, name, why }))} />
        </SettingsSection>
      )}
      {u.kept.length > 0 && (
        <SettingsSection title="Not suggested, still depended on">
          <ul className="space-y-1 text-sm text-muted-foreground">{u.kept.map((k) => <li key={k.id}><Link href={`/metrics/${u.notOpened.metrics.find((m) => m.id === k.id)?.slug}`} className="underline underline-offset-2">{k.name}</Link>: {k.because}</li>)}</ul>
        </SettingsSection>
      )}
      {u.retentionSuggestions.length > 0 && (
        <SettingsSection title="Metrics that could keep less" description={<>Many old values and nobody opened them for {u.unusedDays} days. A Retention is how long a Metric’s values are kept. <strong className="font-medium">Set a Retention</strong> opens the Metric&rsquo;s page with the suggestion filled in and what it would do in counts. Nothing is set, condensed or deleted until you turn it on there.</>}>
          <ul className={rows}>
            {u.retentionSuggestions.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2 first:pt-0 last:pb-0">
                <Link href={`/metrics/${r.slug}`} className="font-medium underline-offset-2 hover:underline">{r.name}</Link>
                <span className="text-xs text-muted-foreground">{r.why}; {retentionWords(r.suggestion)}</span>
                <Link href={`/metrics/${r.slug}?tab=settings&suggest=${retentionToParam(r.suggestion)}#retention`} className="ml-auto inline-flex min-h-11 items-center text-sm underline underline-offset-2 md:min-h-0">Set a Retention</Link>
              </li>
            ))}
          </ul>
        </SettingsSection>
      )}
      {u.readByProgram.length > 0 && <List title="Only read by a program" empty="" items={u.readByProgram} href={metricHref} />}
      <List title="Metrics without values" empty="Every Metric has recent values." items={u.noValues} href={metricHref} />
      {u.projectionOnly.length > 0 && <List title="Metrics with only a Projection" empty="" items={u.projectionOnly} href={metricHref} />}

      <SettingsSection title="Submitters without values" description="Asked for Metrics, and no value from them in 90 days.">
        {u.submitters.length === 0 ? <p className="text-sm text-muted-foreground">Everyone asked has sent values.</p> : (
          <ul className={rows}>
            {u.submitters.map((s) => (
              <li key={s.id} className="py-2 first:pt-0 last:pb-0">
                <span className="font-medium">{s.name}</span> <span className="text-xs text-muted-foreground">{s.kind === "feed" ? "Feed" : s.kind === "contact" ? "Contact" : "Member"}</span>
                <div className="text-xs text-muted-foreground">
                  {s.metrics.map((m, i) => <span key={m.id}>{i > 0 ? ", " : ""}<Link href={`/metrics/${m.slug}`} className="underline underline-offset-2">{m.name}</Link> (owned by {m.owner})</span>)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </SettingsSection>

      {u.filledInFor.length > 0 && (
        <SettingsSection title="Values entered by others" description={`Values someone else filled in for a submitter in the last ${u.unusedDays} days. They count as the submitter's.`}>
          <ul className={rows}>
            {u.filledInFor.map((f) => <li key={f.id} className="flex flex-wrap gap-x-3 py-2 first:pt-0 last:pb-0"><span className="font-medium">{f.name}</span><span className="ml-auto text-xs text-muted-foreground">{f.values} value{f.values === 1 ? "" : "s"}, {f.enteredByOthers} entered by others</span></li>)}
          </ul>
        </SettingsSection>
      )}

      <SettingsSection title="Most looked at, last 30 days">
        <div className="grid gap-4 sm:grid-cols-2">
          {([["Dashboards", u.mostLooked.dashboards.map((d) => ({ ...d, href: `/dashboards/${d.id}` }))], ["Metrics", u.mostLooked.metrics.map((m) => ({ ...m, href: `/metrics/${m.slug}` }))]] as const).map(([label, list]) => (
            <div key={label}>
              <h3 className="mb-1 text-sm font-semibold">{label}</h3>
              {list.length === 0 ? <p className="text-sm text-muted-foreground">None opened yet.</p> : (
                <ol className={rows}>
                  {list.map((r) => <li key={r.id} className="flex gap-3 py-2 first:pt-0 last:pb-0"><Link href={r.href} className="font-medium underline-offset-2 hover:underline">{r.name}</Link><span className="ml-auto shrink-0 text-xs text-muted-foreground">{r.views} open{r.views === 1 ? "" : "s"}</span></li>)}
                </ol>
              )}
            </div>
          ))}
        </div>
      </SettingsSection>
    </FormPage>
  );
}
