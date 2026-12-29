import { cookies, headers } from "next/headers";
import type { Metadata } from "next";
import "./globals.css";
import { getPeopleIn, getProfiles } from "@/lib/data";
import { waitingForYouOnce, pinnedDashboardsOnce, switchableDashboardsOnce, chosenHomeIdOnce } from "@/lib/request-reads";
import { myDeveloperTools } from "@ziffr/core/profile";
import { currentActor, currentWorkspaceId, myWorkspaces, practiceBeingMade, viewerId, WORKSPACE_COOKIE } from "@/lib/viewer";
import { isDemo, personFor, sessionUser, SHOWCASE_COOKIE, showcaseVisit } from "@/lib/auth";
import { showcaseLine, showcaseName, showcasePeople } from "@ziffr/core/showcase-visit";
import { ShowcaseBar } from "@/components/showcase-bar";
import { demoEnabled } from "@/lib/demo-mode";
import { packsInSidebar, settingsGroups, workspaceTree } from "@/lib/settings-links";
import { mayHavePackDrafts } from "@ziffr/core/pack-drafts";
import { mayAddPack } from "@ziffr/core/packs";
import { importOffered } from "@ziffr/core/workspace-import";
import { showsOrganisationRequests } from "@/lib/organisation-requests-link";
import { PackOffers } from "@/components/from-a-pack";
import { GuideLink } from "@/components/nav-parts";
import { AppShell } from "@/components/app-shell";
import { frameBrand } from "@ziffr/core/workspace-brand";
import { StartFrame } from "@/components/start-frame";
import { sidebarCollapsed } from "@/lib/sidebar-state";
import { guideHref } from "@/lib/user-guide";
import { ViewAs } from "@/components/view-as";
import { demoRoles } from "@ziffr/core/team";
import { FeedbackPrompt } from "@/components/feedback-prompt";
import { feedbackPromptFor } from "@ziffr/core/feedback-prompt";
import { hostedByCloud } from "@ziffr/core/installation-days";
import { settingsInEffect } from "@ziffr/core/settings-in-effect";
import { whatThisZiffrOffers } from "@ziffr/core/what-works-here";
import { isInstallationAdmin } from "@ziffr/core/installation-admins";
import { updateNotice } from "@ziffr/core/update-check";
import { hasServerSection } from "@ziffr/core/server-section";
import { trialStatus } from "@ziffr/core/trial-end";
import { upgradeOffer } from "@ziffr/core/upgrade-offer";
import { planInMenu } from "@ziffr/core/plan-status";
import { workspaceExportState } from "@ziffr/core/workspace-export";
import { sessionStartedAt } from "@/lib/session-start";
import { TrialBar, TrialBarForMembers, TrialEnded, TrialEndedForMembers } from "@/components/trial-bar";
import { reachedWords, trialUsage, usageLine } from "@ziffr/core/trial-usage";
import { setupLine } from "@ziffr/core/setup-guide";
import { SetupLine } from "@/components/setup-line";
import { SetupReminder } from "@/components/setup-reminder";
import { reminderUnlessBusy } from "@/lib/setup-reminder";
import { OverLimitBar } from "@/components/over-limit-bar";
import { AccountDeletionBar } from "@/components/account-deletion-bar";
import { WorkspaceDeletionBar } from "@/components/workspace-deletion-bar";
import { workspaceDeletionNotice } from "@ziffr/core/workspace-deletion-request";
import { myAccountDeletion } from "@ziffr/core/account-deletion";
import { ClosingWorkspacesNotice } from "@/components/closing-workspaces-bar";
import { organisationNamesOfWorkspaces } from "@ziffr/core/new-workspace-placement";
import { orderForSwitcher } from "@ziffr/core/switcher-organisation-labels";
import { overLimitBanner, sizeAndUsage } from "@ziffr/core/workspace-usage";
import { Suspense } from "react";
import { PhoneBlockGuard } from "@/components/phone-block-guard";
import { isPhone, phoneBlockOn } from "@/lib/phone-block";
import { Toaster } from "@/components/ui/sonner";
import { RevealHost } from "@/components/reveal-confirm";
import { FlashMessage } from "@/components/flash-message";
import { Button } from "@/components/ui/button";
import { DemoRefusalLinks } from "@/components/demo-refusal";
import { DemoResetLine } from "@/components/demo-reset-line";
import { AnnouncementLine } from "@/components/announcement-line";
import { DEMO_RESET_ANNOUNCEMENT, announcementScope, announcementsFor, fromInstallation } from "@/lib/announcements";
import { shellOrder } from "@/lib/announcement-state";
import { activeInstallationAnnouncements } from "@ziffr/core/installation-announcements";
import { openFirstSteps } from "@ziffr/core/first-steps";
import { FIRST_STEPS_PATH } from "@ziffr/core/first-steps-screens";
import { activeWorkspaceAnnouncements } from "@ziffr/core/workspace-announcements";
import { DemoVisitPrefs } from "@/components/demo-visit-prefs";
import { demoChangesInEffect } from "@ziffr/core/demo-reset-decision";
import { demoLineFacts } from "@ziffr/core/demo-line";
import { LegalFooter } from "@/components/legal-footer";
import { QuickLookHost } from "@/components/metric-quick-look";
import { MetricActionsHost } from "@/components/metric-actions-panel";
import { ServiceWorker } from "@/components/service-worker";
import { ThemeColour } from "@/components/theme-colour";
import { Wordmark } from "@/components/wordmark";
import { HomeScreenHint } from "@/components/home-screen-hint";
import { appearanceFor, appearanceForPerson } from "@/lib/appearance";
import type { Appearance } from "@ziffr/core/appearance";
import { SlideOverProvider } from "@/components/slide-over-host";
import { atAdminAddress, signedInActor } from "@/lib/installation";
import { adminAddress, installationHref, requestSide } from "@ziffr/core/admin-address";
import { environmentName } from "@/lib/environment-name";
import { PageViews } from "@/components/page-views";
import { pageViewSetting } from "@/lib/page-views";
import { SITE_URL } from "@/lib/sign-in";
import { signOut } from "@/app/auth-actions";
import { isPracticeWorkspace } from "@ziffr/core/practice";
import { FONTS } from "@ziffr/core/themes";

/** The tab title carries the environment's name where Ziffr runs its own other addresses (lib/environment-name.ts), so tabs of admin, demo, next and dev differ. */
export async function generateMetadata(): Promise<Metadata> {
  const h = await headers();
  const name = environmentName(h.get("x-forwarded-host") ?? h.get("host"), requestSide(h) === "admin");
  return {
    title: name === "Ziffr" ? "Ziffr" : { default: name, template: `%s · ${name}` },
    description: "Ziffr keeps the record of your numbers: define any number you care about, collect its values from people and systems, and see, share and discuss them over time. A metric tracker for anyone.",
    // Installable (#143): manifest.ts is linked by Next itself; iOS reads its own tags for "Add to Home Screen". There is
    // deliberately no viewport-fit=cover: without it a phone keeps the page clear of the notch and the home bar by itself.
    icons: { icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }], apple: "/icons/apple-touch-icon.png" },
    appleWebApp: { capable: true, title: name, statusBarStyle: "default" },
  };
}

export const dynamic = "force-dynamic";

/** Whether the menu offers the Server section: never in the demo, and never where the server has no console. */
const serverSectionShown = async (demo: boolean, person: string | null | undefined) => !demo && !!person && (await hasServerSection({ personId: person }).catch(() => false));

/** A newer Ziffr for a self-hosted Installation (GLOSSARY: Update Notice): signed-in people only, never a demo or
 * Showcase visit. Only an Installation Admin is sent the command; nothing of a Workspace is read. */
function updateNoticeShown(person: string | null | undefined, demo: unknown, visit: unknown) {
  return person && !demo && !visit ? updateNotice({ personId: person }).catch(() => null) : null;
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // A View Link page, and a Recipient's page (/r), get the page and nothing of the app around it.
  if ((await headers()).get("x-ziffr-view-link") === "1") {
    return (
      <html lang="en">
        <head>
          <ThemeColour appearance="light" />
          <InterfaceFonts />
        </head>
        <body className="min-h-screen bg-background font-sans antialiased">{children}<LegalFooter /></body>
      </html>
    );
  }
  // A phone at a Desktop-first page (spec 0055, #1915): the notice and nothing of the app, no reads of anyone's data.
  if ((await headers()).get("x-ziffr-phone-block")) {
    return <Plain bare appearance={await appearanceForPerson(null)} actions={null}><main className="px-4 py-10">{children}</main></Plain>;
  }
  // The Admin Address (spec 0066) serves only signing in and the Installation's pages: no Workspace, nothing of the app.
  if (await atAdminAddress()) {
    const who = await signedInActor();
    return (
      <Plain appearance={await appearanceForPerson(who?.personId ?? null)} actions={
        <>
          <a href={SITE_URL} className={PLAIN_LINK}>Open Ziffr</a>
          <a href={`${SITE_URL}${guideHref()}/installation-settings`} className={PLAIN_LINK}>User guide</a>
          {who && <form action={signOut}><Button type="submit" variant="link" size="text" className={PLAIN_LINK}>Sign out</Button></form>}
        </>
      }>{children}</Plain>
    );
  }
  // Download my data stands alone: it must open without a Workspace and after an ended trial, and reads none.
  if ((await headers()).get("x-ziffr-my-data")) {
    return <Plain bare appearance={await appearanceForPerson(null)} actions={null}>{children}</Plain>;
  }
  // Signed out, or signed in without a workspace yet: the page (login, welcome, a form link) and only the name.
  const demo = await isDemo();
  const user = demo ? null : await sessionUser();
  // A Showcase visit (spec 0098) is no sign-in: its person is the made-up one, and myWorkspaces gives only that Showcase's Workspaces.
  const { visit, person } = await whoIsAsking(demo, user);
  const workspaces = person ? await myWorkspaces(person) : [];
  const asks = await headers();
  const atFirstSteps = asks.get("x-ziffr-first-steps");
  // The same rule as currentWorkspaceId: a Practice Workspace is a Workspace to show only when the person chose it. Counting it
  // here sent a person who has only that one to the shell, which sent them to /welcome, to First Steps and round again.
  const chosenWorkspace = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  const usable = workspaces.filter((w) => !w.practice || w.id === chosenWorkspace);
  const starting = startsAWorkspace(user, person, atFirstSteps, usable.length);
  if (starting) return <StartPage person={starting}>{children}</StartPage>;
  if (!demo && !usable.length) {
    // Signed in without a Workspace yet: the Installation's lines still show (the same read as the shell, nothing of a person).
    const lines = user ? fromInstallation(await activeInstallationAnnouncements({ demo: false })) : [];
    return (
      <Plain appearance={await appearanceForPerson(person)} actions={<GuideLink href={guideHref()} className={PLAIN_LINK}>User guide</GuideLink>}
        lines={lines.length > 0 && <AnnouncementLine items={shellOrder([], lines, false)} scope={await announcementScope(false)} />}>
        {children}
      </Plain>
    );
  }
  // The shell's reads do not depend on each other, so they run together (one round trip's time, not their sum); the
  // few that depend on the answer (the trial, a Practice Workspace) follow in a second step.
  const [shown, viewer, workspaceId, actor] = await Promise.all([getProfiles(), viewerId(), currentWorkspaceId(), currentActor()]);
  const { role } = actor;
  const packs = packsInSidebar(role, { demo, packDrafts: mayHavePackDrafts(actor) });
  // The count is the number of things Home lists (no page fails over a badge: 0 where it cannot be read). Not awaited: the
  // shell and the page paint first and the badge fills in when the read finishes (the read is shared with Home's own).
  const due = waitingForYouOnce(actor).then((w) => w.count, () => 0);
  const [profiles, practice, trial, overLimit, upgrade, installationAdmin, pinned, dashboardsHref, offersTrials, installationLines, workspaceLines, appearance, collapsed, demoOn, settings, roles, plan, brand, organisationRequests, organisationNames, practiceMaking, showcase, serverSection, update] = await Promise.all([
    // The demo's Viewing as picker offers all its made-up people, also while viewing as its Guest.
    demo ? getPeopleIn(workspaceId) : shown,
    // A Practice Workspace (spec 0063) says so on every page; nothing of the Setup Guide or feedback is offered there.
    demo ? false : isPracticeWorkspace(workspaceId).catch(() => false),
    // A Trial Workspace (spec 0021): its days left on every page, and once it has ended, only the screen that says so.
    demo ? null : trialStatus(workspaceId, actor.role),
    // Over the Workspace Limit (spec 0029): Owners and Admins see it on every page, with a way to the Plan page.
    !demo && (role === "owner" || role === "admin") ? sizeAndUsage(actor).then(overLimitBanner) : null,
    // The upgrade box: only the person who may buy is given anything (the core checks); a failed read shows no box.
    demo ? null : upgradeOffer(actor).catch(() => null),
    // Only the real person behind the session, never a demo visitor.
    person ? isInstallationAdmin({ personId: person }) : false,
    // Pinned dashboards (#509): only those this person may open now, with nothing but id and name.
    pinnedDashboardsOnce(actor),
    // The Dashboards item opens the Main dashboard directly (no redirect round trip): the same rule as /dashboards, the
    // chosen one while the core's own list still holds it. The demo keeps the redirect (its Home is the visit's own).
    demo ? null : Promise.all([switchableDashboardsOnce(actor), chosenHomeIdOnce(actor)]).then(([list, chosen]) => (list.some((d) => d.id === chosen && !d.archived_at) ? `/dashboards/${chosen}` : null), () => null),
    demo ? whatThisZiffrOffers().then((o) => Boolean(o.trial)) : false,
    activeInstallationAnnouncements({ demo }),
    activeWorkspaceAnnouncements(actor),
    appearanceFor(actor, demo),
    sidebarCollapsed(),
    demo ? null : demoEnabled(),
    settingsInEffect(),
    demo ? demoRoles() : null,
    // Plan and billing in the menu: only where there is something to see. A failed read keeps the link.
    demo ? false : planInMenu(actor).catch(() => role === "owner" || role === "admin"),
    // The Workspace's own look in the frame (spec 0098 decision 18): its default Theme's accent and fonts, and its logo.
    frameBrand(actor),
    // The Organisation Requests inbox shows in Settings only for Owners and Admins, and only where the Organisation screens exist (spec 0114); the page and the core check again.
    showsOrganisationRequests(role, actor.workspaceId, demo),
    // The Organisation's name goes with each Workspace only for a person in more than one Organisation (#2105); null otherwise.
    demo ? null : organisationNamesOfWorkspaces(workspaces).catch(() => null),
    // The person's own Practice Workspace while it is still being made: left out of the list above, so the switcher says so (their own only).
    practiceBeingMade(person, demo, visit),
    // The visit's people are those of its own Showcase, read by the session's secret; a visit has no Installation menu, Plan or feedback.
    showcaseShell(visit),
    // The Server section in the menu: only on a managed server, for an Owner or Admin; the page checks again.
    serverSectionShown(demo, person),
    updateNoticeShown(person, demo, visit),
  ]);
  // What the trial has used of its limits (spec 0040): Owners and Admins only, counts of this Workspace alone.
  const noSetup = { applies: false, shown: false, done: 0, total: 0, next: null };
  const demoChanges = demo && demoChangesInEffect(settings);
  const [usageRows, setup, firstSteps, feedback, resetLine, switchable, deletion, workspaceGoing] = await Promise.all([
    trial && !trial.ended ? trialUsage(actor) : null,
    // The Setup Guide's line (spec 0052): only for someone it applies to (never a Guest or the demo: the core says no), and
    // only counts and a step name go to the browser. A trial that has ended shows its own screen instead.
    demo || practice || trial?.ended ? noSetup : setupLine(actor).catch(() => noSetup),
    // First Steps (spec 0067): while its Owner has a step left, the core says which; nothing for anyone else.
    demo || practice || trial?.ended ? null : openFirstSteps(actor).catch(() => null),
    // The Feedback Prompt (ticket #722): only a signed-in member, never the demo; the core decides, the page gets one flag.
    demo || practice ? null : feedbackPromptFor(actor).catch(() => null),
    // The demo saves and sends nothing (spec 0021, #271): say so on every page, and where to get it for real when this Ziffr offers trials.
    // Where visitors may change the demo (spec 0051), the line also says when it starts fresh; elsewhere it stays as it was.
    demoChanges ? demoLineFacts().catch(() => null) : null,
    demoChanges ? switchableDashboardsOnce(actor) : null,
    // A waiting deletion of this person's own account (spec 0071): its day and "Keep my account" on every page; never the demo.
    demo ? null : myAccountDeletion(actor).catch(() => null),
    // A waiting deletion of this Workspace (spec 0084), for Owners and Admins only: its day and Cancel on every page.
    demo ? null : workspaceDeletionNotice(actor).catch(() => null),
  ]);
  // The Setup Reminder (GLOSSARY: Setup Reminder): never in a visit where the Feedback Prompt is due, nor where the steps are the page.
  const reminder = await reminderUnlessBusy(actor, [demo, practice, trial, feedback, atFirstSteps, asks.get("x-ziffr-use-pack")]);
  const usage = usageRows ? { line: usageLine(usageRows), reached: usageRows.map(reachedWords).filter((w): w is string => w !== null) } : null;
  // Workspaces of one Organisation sit together, the Organisations in the order they first appear.
  const switcherWorkspaces = orderForSwitcher(workspaces.map((w) => ({ id: w.id, name: w.name, ...(w.stage ? { stage: w.stage } : {}), ...(w.practice ? { practice: true } : {}), ...(organisationNames?.get(w.id) ? { organisation: organisationNames.get(w.id) } : {}) })));
  const accountOf = demo ? null : visit ? { name: profiles.find((p) => p.id === viewer)?.name ?? "", workspaces: switcherWorkspaces, current: workspaceId, guest: role === "guest", showcase } : { name: profiles.find((p) => p.id === viewer)?.name ?? "", workspaces: switcherWorkspaces, current: workspaceId, practiceMaking, installationAdmin, plan, serverSection, installationHref: installationAdmin ? installationHref("/installation") : undefined, guest: role === "guest", developer: role !== "guest" && (await myDeveloperTools(actor)), demo: Boolean(demoOn), sendFeedback: !practice && hostedByCloud(settings) };
  // On a phone the demo bar is this one control; "Leave the demo" and the guided tour are in More.
  const demoControls = demo && roles ? <ViewAs profiles={profiles.filter((p) => !p.contact)} current={viewer} roles={roles} /> : undefined;
  // And pins and Home are the visit's own, kept in its browser: it is told the dashboards the person viewed as may open (id and name only).
  const visitPrefs = demoChanges && switchable ? { person: viewer, known: switchable.map((d) => ({ id: d.id, name: d.name })), demoPinned: pinned.map((p) => ({ id: p.id, name: p.name })) } : null;
  // The Announcement line (GLOSSARY: Announcement): the demo's built-in notice that it is shared or read-only and when it starts
  // fresh (it carries the countdown, so the screen has one notice, not two), then those an Installation Admin wrote, then those
  // an Owner or Admin of this Workspace wrote (none for a Guest or in the demo), all on now for this visit. Each is dismissable for the visit unless it cannot be; only what the line shows is sent.
  const announcements = shellOrder(announcementsFor({ demo, changes: Boolean(demoChanges), offersTrials }), fromInstallation(installationLines), Boolean(demoChanges), fromInstallation(workspaceLines));
  const demoNote = announcements.length ? (
    <AnnouncementLine
      items={announcements}
      scope={await announcementScope(demo)}
      extra={resetLine ? { [DEMO_RESET_ANNOUNCEMENT]: <DemoResetLine key={`${resetLine.generation}:${resetLine.resetAt}:${resetLine.nextResetAt}`} {...resetLine} /> } : {}}
    />
  ) : null;
  const banners = (
    <>
      {showcase && <ShowcaseBar showcase={showcase.name} person={profiles.find((p) => p.id === viewer)?.name ?? ""} partner={showcase.partner} talkTo={showcase.talkTo} />}
      {/* Owners and Admins get the bar with counts and links; everyone else the plain words (spec 0040). */}
      {trial && !trial.ended && (role === "owner" || role === "admin"
        ? <TrialBar daysLeft={trial.daysLeft} endsAt={trial.endsAt} isOwner={role === "owner"} keeps={trial.keeps} usage={usage} boxed={upgrade?.kind === "trial"} />
        : <TrialBarForMembers owner={trial.ownerName} endsAt={trial.endsAt} keeps={trial.keeps} />)}
      {/* Under the trial bar (spec 0052). */}
      {setup.shown && <SetupLine done={setup.done} total={setup.total} next={setup.next} remindedOnHome={Boolean(reminder)} />}
      <SetupReminder reminder={reminder} />
      {overLimit && <OverLimitBar words={overLimit} />}
      {workspaceGoing && <WorkspaceDeletionBar canCancel={actor.role === "owner"} day={new Date(workspaceGoing.runAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })} />}
      <ClosingWorkspacesNotice personId={actor.personId} keyed={!!actor.key} demo={!!demo} workspaceId={workspaceId} />
      {deletion && <AccountDeletionBar now={deletion.path === "now"} day={new Date(deletion.runAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })} />}
      {/* After signing in, once, on a phone (spec 0055): the demo is no sign-in, and an ended trial has nothing to come back
          to. It waits while the Setup line or the First Steps line asks for something. */}
      {!demo && !trial?.ended && <HomeScreenHint wait={setup.shown || firstSteps?.hidden === false} />}
    </>
  );
  // The Workspace's colours and fonts, except in the high-contrast Appearance, which is the person's own and stays as it is.
  const brandStyle = brand && appearance !== "contrast" ? (brand.vars as React.CSSProperties) : undefined;
  return (
    <html lang="en" data-appearance={appearance}>
      <head>
        <ThemeColour appearance={appearance} />
        <InterfaceFonts />
      </head>
      <body className="min-h-screen bg-background font-sans antialiased" style={brandStyle}>
        {brand?.fonts.map((href) => <link key={href} href={href} rel="stylesheet" precedence="theme-font" data-theme-font={href} />)}
        <PrefsScope visit={visitPrefs}>
        <PackOffers may={mayAddPack(actor)}>
        {/* What the menus list, not who may see what (phone-block.ts): the same reading of the request as the notice, so the first paint is right. */}
        <AppShell phoneBlock={{ on: phoneBlockOn(process.env.ZIFFR_PHONE_BLOCK), phone: isPhone(asks.get("sec-ch-ua-mobile"), asks.get("user-agent")) }} workspace={workspaceTree(role, packs)} settings={settingsGroups(role, packs, organisationRequests, importOffered())} pinned={pinned} due={due} dashboardsHref={dashboardsHref ?? undefined} guide={guideHref()} account={accountOf} demo={demoControls} people={demo ? { profiles: profiles.filter((p) => !p.contact), current: viewer } : undefined} collapsed={collapsed} setup={{ applies: setup.applies, shown: setup.shown, continueHref: firstSteps ? `${FIRST_STEPS_PATH}?step=${firstSteps.next}` : null }} banners={<>{demoNote}{banners}</>} upgrade={upgrade} brand={brand ? { name: brand.name, logo: brand.logo } : null} update={update}>
          {trial?.ended ? (role === "owner" || role === "admin" ? <TrialEnded deletedAt={trial.deletedAt} cancelled={trial.cancelled} isOwner={role === "owner"} only={workspaces.length <= 1} workspaceExport={role === "owner" ? await workspaceExportState(actor, { sessionStartedAt: await sessionStartedAt() }).catch(() => null) : null} /> : <TrialEndedForMembers owner={trial.ownerName} cancelled={trial.cancelled} />) : children}
        </AppShell>
        </PackOffers>
        </PrefsScope>
        <LegalFooter className="border-t border-border" />
        {demo && offersTrials && <DemoRefusalLinks />}
        {/* Not over a flow of questions: First Steps and "Use this pack". */}
        {feedback && !atFirstSteps && !asks.get("x-ziffr-use-pack") && <FeedbackPrompt askForStar={feedback.askForStar} />}
        <Toaster />
        <RevealHost />
        <FlashMessage />
        {phoneBlockOn(process.env.ZIFFR_PHONE_BLOCK) && <PhoneBlockGuard />}
        <Suspense fallback={null}><QuickLookHost /><MetricActionsHost /></Suspense>
        {/* The live App Look editor (spec 0121): only for Owners and Admins, never the demo or a key; the core checks again on save. */}
        <ServiceWorker />
        <PageViewScript />
      </body>
    </html>
  );
}

/** The stylesheets of the interface fonts, for the `head` of every shell: the App Router's root layout, so they load on
 * every route. Each is the Theme font's own address and carries ThemeScope's mark, so a Theme that uses the same font
 * does not ask for it again. */
// Who is at First Steps without a Workspace, or for one more (never in the demo: there is no user there).
function startsAWorkspace(user: { email?: string } | null, person: string | null, atFirstSteps: string | null, workspaces: number): { id: string; email?: string } | null {
  return user && person && atFirstSteps && (atFirstSteps === "another" || !workspaces) ? { id: person, email: user.email } : null;
}

// First Steps (spec 0093) before a Workspace exists, or for one more: the app's frame with nothing of any Workspace in
// it. No name, pin or number of a Workspace is read for it or sent.
async function StartPage({ person, children }: { person: { id: string; email?: string }; children: React.ReactNode }) {
  const lines = fromInstallation(await activeInstallationAnnouncements({ demo: false }));
  return (
    <Plain bare appearance={await appearanceForPerson(person.id)} actions={null}>
      <StartFrame person={{ id: person.id, email: person.email ?? "" }} guide={guideHref()} collapsed={await sidebarCollapsed()}
        banners={lines.length > 0 && <AnnouncementLine items={shellOrder([], lines, false)} scope={await announcementScope(false)} />}>
        {children}
      </StartFrame>
    </Plain>
  );
}

// Off unless the Installation sets it. The shell of a View Link and of a Recipient's page has none, nor does the Admin Address.
async function PageViewScript() {
  const admin = adminAddress();
  const setting = (await atAdminAddress()) ? null : pageViewSetting(process.env, SITE_URL, admin.state === "on" ? admin.origin : undefined);
  return setting ? <PageViews {...setting} /> : null;
}

function InterfaceFonts() {
  return (
    <>
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      {[FONTS.inter.href, FONTS["geist-mono"].href].map((href) => (
        <link key={href} href={href} rel="stylesheet" data-theme-font={href} />
      ))}
    </>
  );
}

/** A link or button in the header of the plain shell. */
const PLAIN_LINK = "text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline max-md:-my-3 max-md:inline-flex max-md:min-h-11 max-md:items-center";

/** The page without the app around it: Ziffr's wordmark, a few links and the page. `bare` leaves the wordmark, the links and
 * the page's column to the page itself. */
function Plain({ appearance, actions, lines, children, bare }: { appearance: Appearance; actions: React.ReactNode; lines?: React.ReactNode; children: React.ReactNode; bare?: boolean }) {
  return (
    <html lang="en" data-appearance={appearance}>
      <head>
        <ThemeColour appearance={appearance} />
        <InterfaceFonts />
      </head>
      <body className="min-h-screen bg-background font-sans antialiased">
        {!bare && (
          <header className="mx-auto flex max-w-(--layout-wide) flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3 sm:px-6 [body:has([data-auth-split])_&]:hidden">
            {/* A page in the signed-out frame (AuthShell) shows the wordmark itself, above its card. */}
            <span className="flex [body:has([data-auth-shell])_&]:hidden"><Wordmark className="h-7" /></span>
            <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-3">{actions}</div>
          </header>
        )}
        {lines}
        {/* Pages that open a panel at the side, such as the Installation's Announcements, need its provider here too. */}
        <SlideOverProvider>
          {bare ? children : <main className="mx-auto max-w-(--layout-wide) px-4 py-8 sm:px-6 [body:has([data-auth-split])_&]:max-w-none [body:has([data-auth-split])_&]:p-0">{children}</main>}
        </SlideOverProvider>
        <LegalFooter className="[body:has([data-auth-split])_&]:hidden" />
        <Toaster />
        <RevealHost />
        <FlashMessage />
        <ServiceWorker />
        <PageViewScript />
      </body>
    </html>
  );
}

/** Gives the page the visit's own pins and Home where visitors may change the demo (spec 0051); elsewhere it adds nothing. */
function PrefsScope({ visit, children }: { visit: { person: string; known: { id: number; name: string }[]; demoPinned: { id: number; name: string }[] } | null; children: React.ReactNode }) {
  return visit ? <DemoVisitPrefs {...visit}>{children}</DemoVisitPrefs> : <>{children}</>;
}

/** What a Showcase visit's menu shows: the Showcase's name and the made-up people of that Showcase only (read by the session's secret). */
async function showcaseShell(visit: { showcase: string; personId: string } | null) {
  if (!visit) return undefined;
  const people = await showcasePeople((await cookies()).get(SHOWCASE_COOKIE)?.value);
  const line = await showcaseLine(visit.showcase);
  return { name: await showcaseName(visit.showcase), partner: line.partner, talkTo: line.talkTo, people: people.map((p) => ({ id: p.id, name: p.name, role: p.role, workspace: p.workspaceName })), current: visit.personId };
}

/** The Showcase visit of this request, if any, and the person asking: the visit's made-up person, else the signed-in one. */
async function whoIsAsking(demo: boolean, user: Awaited<ReturnType<typeof sessionUser>>) {
  const visit = demo ? null : await showcaseVisit();
  return { visit, person: visit ? visit.personId : user ? await personFor(user) : null };
}
