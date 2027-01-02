// The sign-in page (GLOSSARY: Installation, Trial Workspace): one form, the same words on every Installation (#759).
// Hosted Ziffr draws it beside a panel of example screens (sign-in-panel.ts); everywhere else it is the plain column.
// Where this Ziffr offers trials, one line says that a new address gets an account; elsewhere there is no sign-up
// wording at all. The demo, where it is on, is one small link. At the Admin Address the page is for the people who run
// this Ziffr: no account, tips or demo words.
import { redirect } from "next/navigation";
import { demoOnly, isDemo, sessionUser } from "@/lib/auth";
import { enabledProviders, PROVIDER_LABEL } from "@/lib/sign-in";
import { buttonVariants } from "@/components/ui/button";
import { AuthHeading, AuthNotice, AuthShell } from "@/components/auth-shell";
import { cn } from "@/lib/utils";
import { LoginForm } from "./form";
import { whatThisZiffrOffers } from "@ziffr/core/what-works-here";
import { trialsOpen } from "@ziffr/core/trials";
import { authHookSecrets } from "@ziffr/core/auth-email";
import { turnstileSiteKey } from "@/lib/turnstile";
import { cleanPartnerCode } from "@ziffr/core/partner-code-shape";
import { installationIsHosted } from "@ziffr/core/organisations";
import { partnerWords } from "@/lib/partner-words";
import { settingsInEffect } from "@ziffr/core/settings-in-effect";
import { demoChangesInEffect } from "@ziffr/core/demo-reset-decision";
import { publicAnnouncements } from "@ziffr/core/installation-announcements";
import { AnnouncementLine } from "@/components/announcement-line";
import { signInAnnouncements } from "@/lib/announcements";
import { atAdminAddress } from "@/lib/installation";
import { ForgetSetUpAnswers } from "@/app/use-pack/forget";
import { SignInSplit } from "@/components/sign-in-panel";
import { showSignInPanel } from "@/lib/sign-in-panel";
import { TipsNotice } from "@/components/tips-notice";
import { noteTipsDefault } from "@ziffr/core/tips-default-since";

/** The way into the shared demo. A plain link, so a full page load: /demo sets the cookie in the middleware, and the
 * root layout's header must be drawn again for it (#14). */
const DEMO_LINK = <a href="/demo" className="font-medium text-foreground underline underline-offset-4 hover:no-underline max-md:-my-3 max-md:inline-flex max-md:min-h-11 max-md:items-center">Or try the demo first</a>;

const PLAIN_LINK = "underline underline-offset-4 hover:text-foreground max-md:inline-flex max-md:min-h-11 max-md:items-center";

/** Under the demo-only page: hosted Ziffr is the way to one's own numbers; the public source is the second line. The link's
 * class is how the visitor statistics of the demo count clicks on it (Plausible's tagged events; inert without that script). */
const DEMO_ONLY_BELOW = (
  <>
    <p>To use Ziffr with your own numbers, <a href="https://app.ziffr.net" className={cn(PLAIN_LINK, "font-medium text-foreground", "plausible-event-name=Start+trial+click")}>start a free trial</a>.</p>
    <p className="mt-2">The code is public: <a href="https://github.com/ziffr/ziffr" className={PLAIN_LINK}>see it on GitHub</a>, or run Ziffr yourself.</p>
  </>
);

/** The public Announcements that are on now (spec 0054). The one read for someone not signed in: text, link and level only,
 * nothing about people, Workspaces or settings. There is no visit to dismiss in, so they are simply shown. */
async function publicLine() {
  const items = await signInAnnouncements(await isDemo(), publicAnnouncements);
  return items.length ? <AnnouncementLine items={items} scope="sign-in" /> : null;
}

/** Sign in, or start an account where trials are offered. */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; failed?: string; partner?: string }> }) {
  if (await sessionUser()) redirect("/");
  const announcements = await publicLine();
  // A public demo (ZIFFR_DEMO_ONLY=1): no sign-in, only the way in to the demo and to Ziffr itself.
  if (demoOnly()) {
    // Where visitors may change the demo (spec 0051) the page says so; with the setting off the old words stay.
    const mayChange = demoChangesInEffect(await settingsInEffect());
    return (
      <>
      {announcements}
      <AuthShell below={DEMO_ONLY_BELOW}>
        <AuthHeading title="Try Ziffr">
          {mayChange
            ? "Try a made-up online shop. No account needed. What you change is shared with every visitor and gone when the demo starts fresh, every 15 minutes."
            : "Look around a made-up online shop. No account needed, and nothing you do there is saved."}
        </AuthHeading>
        <a href="/demo" className={cn(buttonVariants({ variant: "default", size: "lg" }), "w-full")}>Try the demo</a>
      </AuthShell>
      </>
    );
  }
  const sp = await searchParams;
  const settings = await settingsInEffect();
  const offers = await whatThisZiffrOffers(settings);
  const siteKey = turnstileSiteKey(settings);
  // The Admin Address (spec 0066): no demo, no new accounts, and nothing said or noted about Tips.
  const adminAddress = await atAdminAddress();
  const trial = offers.trial && !adminAddress;
  const tips = trial && (await noteTipsDefault(settings));
  // A sign-up link's Partner Code (hosted only) travels with the sign-in link, so it works in another browser too.
  const partner = cleanPartnerCode(sp.partner);
  const noted = !adminAddress && partner && (!sp.next || sp.next === "/") && (await installationIsHosted()) ? partner : null;
  const codes = authHookSecrets().length > 0;
  // The form stays when trials are full: whoever has one already still signs in to it.
  const full = trial ? !(await trialsOpen()) : false;
  const demoOffered = offers.demo && !adminAddress;
  const form = (
    <LoginForm above={<>
      <AuthHeading title={adminAddress ? "Admin sign-in" : "Sign in to Ziffr"}>
        {adminAddress ? "For the people who run this Ziffr." : trial && !full ? "New here? The same link creates your account." : null}
      </AuthHeading>
      {sp.failed && <AuthNotice>Signing in did not work. An email link works once, and only in the browser that asked for it. {codes ? "Ask for a new email here, then type its 6-digit code or open its link in this browser. Opening a link also uses up the code in the same email." : "Ask for a new email here, then open its link in this browser."}</AuthNotice>}
      {noted && <p className="mb-6 break-words rounded-[var(--radius-control)] border border-border p-3 text-sm">{partnerWords(noted)}</p>}
      {full && <p role="status" className="mb-6 rounded-[var(--radius-control)] border border-border p-3 text-sm">All new trials are taken right now. If you have one already, sign in to it here.</p>}
    </>}
    // Said before anyone submits, also while trials are full: an invited person still comes this way.
    below={tips ? <TipsNotice short /> : null} next={noted ? `/first-steps?partner=${noted}` : sp.next} providers={enabledProviders().map((p) => ({ id: p, label: PROVIDER_LABEL[p] }))} turnstileSiteKey={siteKey} codes={codes} />
  );
  return (
    <>
    {announcements}
    {/* Whoever signed out leaves no answers of a Pack set-up behind (spec 0068). */}
    <ForgetSetUpAnswers />
    {adminAddress || showSignInPanel({ demoOnly: false, demoVisit: await isDemo(), adminAddress }) ? (
      <SignInSplit admin={adminAddress}>
        {form}
        {/* A plain link for the same reason as DEMO_LINK. */}
        {demoOffered && <p className="mt-4 text-sm">{DEMO_LINK}</p>}
      </SignInSplit>
    ) : (
      <AuthShell below={demoOffered ? DEMO_LINK : undefined}>{form}</AuthShell>
    )}
    </>
  );
}
