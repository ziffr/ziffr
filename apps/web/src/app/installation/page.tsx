// Installation Overview (spec 0025, tickets #196 and #197, and spec 0084 ticket B1; GLOSSARY: Installation Settings,
// Installation Admin): for the people who run this Installation and nobody else. It lists what needs them, each item
// linking to the exact field, above a few headline numbers from the Usage totals. While the Installation has no
// Installation Admin, a signed-in person can claim it here with the setup code from the server log; once it has one,
// anyone else gets "not found". The sections of the old Settings page live on pages of their own.
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PanelShell } from "./panel-nav";
import { LegacyAnchor } from "./legacy-anchor";
import { atAdminAddress, installationActor, panelAnswersHere, SECOND_FACTOR_PATH, ziffrVersion } from "@/lib/installation";
import { adminMfaSetting, secondFactorState } from "@ziffr/core/admin-second-factor-rules";
import { secondFactorStatus } from "@ziffr/core/admin-second-factor";
import { PANEL_PAGES, panelPath, sectionPath } from "@/lib/panel-routes";
import { installationClaimed, isInstallationAdmin, prepareSetupCode } from "@ziffr/core/installation-admins";
import { installationHealth, SENDING_LATE_MINUTES } from "@ziffr/core/installation-health";
import { installationSettingsView } from "@ziffr/core/installation-settings";
import { installationNeeds } from "@ziffr/core/installation-needs";
import { updateNotice } from "@ziffr/core/update-check";
import { UpdateCommand } from "@/components/update-notice";
import { installationUsage, type UsageDay } from "@ziffr/core/installation-usage";
import { PageHeader } from "@/components/page-header";
import { ClaimForm } from "./claim";
import { dogfoodDashboardUrl } from "./dogfood-link";
import { MarketplaceNotice } from "./marketplace-notice";
import { MARKETPLACE_CONNECTION_WORDS, marketplaceConnectionView, marketplaceSwitchFixed } from "@ziffr/core/marketplace-connection";
import { marketplaceConfig } from "@ziffr/core/marketplace";
import { settingsInEffect } from "@ziffr/core/settings-in-effect";
import { DesktopOnly } from "@/components/desktop-only";

const LINK = "underline underline-offset-2";
const n = (x: number) => x.toLocaleString("en-US");
const VALUE_KEYS = ["values_web", "values_email", "values_slack", "values_telegram", "values_api", "values_feed", "values_mcp"];

/** A figure of one day, or null when that day has none. */
const figure = (d: UsageDay | undefined, key: string): number | null => (d && typeof d[key] === "number" ? (d[key] as number) : null);
/** All values recorded on a day, from every Source, or null when the day has no such figure. */
const valuesOf = (d: UsageDay | undefined): number | null => (d && VALUE_KEYS.some((k) => typeof d[k] === "number") ? VALUE_KEYS.reduce((s, k) => s + (typeof d[k] === "number" ? (d[k] as number) : 0), 0) : null);

/** A small line of one figure over the days the totals cover; days without it are skipped. Decorative: the words say it. */
function Trend({ points }: { points: number[] }) {
  if (points.length < 2) return null;
  const lo = Math.min(...points), hi = Math.max(...points), span = hi - lo || 1;
  const xy = points.map((v, i) => `${((i / (points.length - 1)) * 100).toFixed(1)},${(22 - ((v - lo) / span) * 20).toFixed(1)}`).join(" ");
  return <svg viewBox="0 0 100 24" preserveAspectRatio="none" className="mt-2 h-6 w-full text-primary" aria-hidden="true"><polyline points={xy} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" /></svg>;
}

/** One headline number with how it moved over the days the totals cover, and its small trend. */
function Headline({ label, now, before, points }: { label: string; now: number | null; before: number | null; points: number[] }) {
  const change = now !== null && before !== null ? now - before : null;
  return (
    <li className="rounded-[var(--radius-card)] border border-border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="fig text-2xl">{now === null ? "·" : n(now)}</p>
      {change !== null && change !== 0 && <p className="text-xs text-muted-foreground">{change > 0 ? "Up" : "Down"} {n(Math.abs(change))} over {"the last week"}</p>}
      <Trend points={points} />
    </li>
  );
}

export default async function InstallationPage() {
  if (!(await panelAnswersHere())) notFound();
  const actor = await installationActor();
  if (!actor) redirect("/login?next=/installation");
  if (await isInstallationAdmin(actor)) {
    // Where a second factor is required, nothing of the panel is drawn without a verified code (spec 0084 B3).
    if (adminMfaSetting() === "required" && (secondFactorState(actor.assurance, "required") !== "ok" || (await secondFactorStatus(actor)).lockedUntil)) redirect(SECOND_FACTOR_PATH);
    const version = ziffrVersion();
    const [health, view, days, wants, market] = await Promise.all([installationHealth(actor), installationSettingsView(actor), installationUsage(actor), installationNeeds(actor), marketplaceConnectionView(actor)]);
    // The same notice as in the menu, shown here for as long as this Installation is behind.
    const update = await updateNotice(actor).catch(() => null);
    // What needs the people who run this Installation, from what Ziffr records anyway; each links to the exact field.
    const needs: { key: string; words: string; href: string }[] = [];
    const mail = view.sections.find((s) => s.id === "mail");
    if (mail && !mail.working) needs.push({ key: "mail", words: "Mail is not set up or not working, so no email can leave.", href: panelPath("connections", "mail") });
    if (health.late) needs.push({ key: "late", words: `A message has been due for more than ${SENDING_LATE_MINUTES} minutes.`, href: panelPath("health", "messages-heading") });
    const failed = health.failed.reduce((s, f) => s + f.day, 0);
    if (failed > 0) needs.push({ key: "failed", words: `${n(failed)} ${failed === 1 ? "message" : "messages"} failed for good in the last 24 hours.`, href: panelPath("health", "messages-heading") });
    const jobs = health.jobs.filter((j) => (j.failed ?? 0) > 0);
    if (jobs.length) needs.push({ key: "jobs", words: `Background jobs that failed in the last 7 days: ${jobs.map((j) => j.name).join(", ")}.`, href: panelPath("health", "jobs-heading") });
    const plural = (k: number, one: string, many: string) => `${n(k)} ${k === 1 ? one : many}`;
    if (wants.trialsEnding > 0) needs.push({ key: "trials", words: `${plural(wants.trialsEnding, "trial ends", "trials end")} within 7 days.`, href: "/installation/workspaces?filter=trial_ending" });
    if (wants.neverSignedIn > 0) needs.push({ key: "never", words: `${plural(wants.neverSignedIn, "person signed up", "people signed up")} more than a day ago and never signed in.`, href: "/installation/users?filter=never_signed_in" });
    // The Deletions page is still to come (spec 0084): until then these open Users.
    if (wants.deletionsWaiting > 0) needs.push({ key: "deleting", words: `${plural(wants.deletionsWaiting, "account deletion waits", "account deletions wait")} for its day.`, href: panelPath("users") });
    if (wants.deletionsFailed > 0) needs.push({ key: "delfailed", words: `${plural(wants.deletionsFailed, "account deletion was", "account deletions were")} refused or failed.`, href: panelPath("users") });
    const last = days.at(-1);
    const dogfood = dogfoodDashboardUrl(process.env.ZIFFR_DOGFOOD_DASHBOARD_URL);
    const trend = (get: (d: UsageDay) => number | null) => days.slice(-30).map(get).filter((v): v is number => v !== null);
    const week = days.length > 7 ? days[days.length - 8] : days[0];
    const targets = Object.fromEntries(["admins", "practice", "encryption", "changes", "announcements", "mail", "replies", "mailbox", "telegram", "slack", "teams", "sending", "keep", "limits", "trial_limits", "trials", "usage", "slides", "marketplace", "bots", "demo", "feedback"].map((id) => [id, sectionPath(id)!]));
    return (
      <PanelShell current="overview" title="Overview" sub={`What needs you, and how this Ziffr is used. Only Installation Admins see this page.${version ? ` This is Ziffr ${version}.` : ""}`}>
        <LegacyAnchor targets={targets} />
        {!(await atAdminAddress()) && <DesktopOnly path="/installation" />}
        <div className="layout-reading space-y-10 text-sm">
          {market.noticeDue && <MarketplaceNotice words={MARKETPLACE_CONNECTION_WORDS} on={market.on} waiting={market.waiting} fixed={market.fixed} />}
          {update?.admin && (
            <section aria-labelledby="update-heading" className="space-y-2">
              <h2 id="update-heading" className="text-lg font-medium">Update available</h2>
              <p>Ziffr {update.latest} is available (you have {update.running}). To update, run this on the computer where Ziffr is installed:</p>
              <UpdateCommand {...update.admin} />
              <p><a href={update.notesUrl} target="_blank" rel="noreferrer" className={LINK}>What&apos;s new</a></p>
            </section>
          )}
          <section aria-labelledby="needs-heading" className="space-y-3">
            <h2 id="needs-heading" className="text-lg font-medium">Needs you</h2>
            {needs.length ? (
              <ul className="divide-y divide-border rounded-[var(--radius-card)] border border-border">
                {needs.map((i) => <li key={i.key} className="flex flex-wrap items-center justify-between gap-2 p-3"><span>{i.words}</span><Link href={i.href} className={LINK}>Open</Link></li>)}
              </ul>
            ) : <p>Nothing needs you right now.</p>}
          </section>
          <section aria-labelledby="numbers-heading" className="space-y-3">
            <h2 id="numbers-heading" className="text-lg font-medium">Numbers</h2>
            {dogfood && <p><a href={dogfood} className={`inline-flex min-h-11 items-center ${LINK}`}>Open the dogfood dashboard</a></p>}
            {last ? (
              <>
                <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <Headline label="Users" now={figure(last, "people")} before={figure(week, "people")} points={trend((d) => figure(d, "people"))} />
                  <Headline label="Workspaces" now={figure(last, "workspaces")} before={figure(week, "workspaces")} points={trend((d) => figure(d, "workspaces"))} />
                  <Headline label="Active Workspaces (7 days)" now={figure(last, "workspaces_active_7d")} before={figure(week, "workspaces_active_7d")} points={trend((d) => figure(d, "workspaces_active_7d"))} />
                  <Headline label="Trials running" now={figure(last, "workspaces_trial")} before={figure(week, "workspaces_trial")} points={trend((d) => figure(d, "workspaces_trial"))} />
                  <Headline label={`Values on ${last.day}`} now={valuesOf(last)} before={valuesOf(week)} points={trend(valuesOf)} />
                </ul>
                <p className="text-muted-foreground">Counts only, from the daily Usage totals. <Link href={panelPath("usage")} className={LINK}>All days</Link></p>
              </>
            ) : <p>No Usage totals yet. They are counted once a day.</p>}
          </section>
          <section aria-labelledby="health-heading" className="space-y-2">
            <h2 id="health-heading" className="text-lg font-medium">Health</h2>
            <p>{needs.some((i) => i.key !== "mail") ? "Something in the background work needs a look." : "Messages and background jobs are running."} <Link href={panelPath("health")} className={LINK}>Open Health</Link></p>
          </section>
          <section aria-labelledby="pages-heading" className="space-y-2">
            <h2 id="pages-heading" className="text-lg font-medium">Pages</h2>
            <ul className="columns-2 gap-6">
              {PANEL_PAGES.filter((p) => p.id !== "overview" && p.id !== "feedback").map((p) => <li key={p.id}><Link href={p.path} className={LINK}>{p.label}</Link></li>)}
            </ul>
          </section>
        </div>
      </PanelShell>
    );
  }
  // Someone else on an Installation that is run already: the page is not there for them.
  if (await installationClaimed()) notFound();
  // Where a second factor is required, whoever claims enrols and verifies one first.
  if (secondFactorState(actor.assurance, adminMfaSetting()) !== "ok") redirect(SECOND_FACTOR_PATH);
  // The code printed at start may be gone from the log: opening this page prints one if none waits.
  await prepareSetupCode({ fresh: false });
  const [fixed, settings] = await Promise.all([marketplaceSwitchFixed(), settingsInEffect()]);
  return (
    <>
      <PageHeader title="Claim this Installation" keepOnPhone sub="Nobody runs this Ziffr on the page yet. Whoever can read the server's log can become its first Installation Admin." />
      <ClaimForm words={MARKETPLACE_CONNECTION_WORDS} fixed={fixed ? marketplaceConfig(settings).on : null} />
    </>
  );
}
