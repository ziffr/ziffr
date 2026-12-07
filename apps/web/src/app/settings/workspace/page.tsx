// Workspace settings, General (spec 0006, tickets #96 and #97; spec 0017, ticket #39; spec 0022, tickets #108 and #130;
// GLOSSARY: Workspace, Workspace Profile, Fiscal Year, Number Style, Attainment): the workspace's name, its clock, its
// year start, its Announcements (spec 0054), its Number Style, its Attainment method and its Workspace Profile
// (shown as About your business, right after the name). Owners and Admins change them;
// everyone else reads. Owners and Admins also see its Size and usage (spec 0029).
import { redirect } from "next/navigation";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { localTime, workspaceClock } from "@ziffr/core/workspace-clock";
import { yearStartChoices } from "@ziffr/core/fiscal-year";
import { workspaceAnswerLanguages, workspaceAttainmentMethod, workspaceName, workspaceNumberStyle, workspaceProfile, workspaceQuickAdd } from "@ziffr/core/workspace-settings";
import { ANSWER_LANGUAGES } from "@ziffr/core/numbers";
import { COUNTRIES, CURRENCIES } from "@ziffr/core/workspace-profile";
import { workspaceEncrypted } from "@ziffr/core/workspace-keys";
import { FormPage } from "@/components/page-templates";
import { WorkspaceClock } from "./clock";
import { quietHours } from "@ziffr/core/quiet-hours";
import { setWorkspaceQuietHours } from "@/app/settings-actions";
import { QuietHoursForm } from "../quiet-hours-form";
import { WorkspaceNameForm, WorkspaceProfileForm } from "./forms";
import { NumberStyleForm } from "./number-style";
import { AnswerLanguagesForm } from "./answer-languages";
import { AttainmentMethodForm } from "./attainment-method";
import { YearStartForm } from "./year-start";
import { QuickAddForm } from "./quick-add";
import { OrganisationNameForm } from "./organisation-name";
import { organisationToRename } from "@ziffr/core/organisations";
import { AcceptsOffersForm } from "./accepts-offers";
import { offersAreOn, workspaceAcceptsOffers } from "@ziffr/core/accepts-offers";
import { WorkspaceRetention } from "@/components/retention-form";
import { defaultRetention } from "@ziffr/core/retention-setting";
import { SizeAndUsage } from "./size-usage";
import { TrialLinks } from "./trial-links";
import { trialStatus } from "@ziffr/core/trial-end";
import { BillingSection } from "./billing";
import { billingScreen } from "@ziffr/core/billing-owner";
import { sizeAndUsage } from "@ziffr/core/workspace-usage";
import { handoverOffered } from "@ziffr/core/cloud-api";
import { workspaceSettableLimits } from "@ziffr/core/limits";
import { LimitsForm } from "@/components/limits-form";
import { setWorkspaceSettableLimit } from "@/app/settings-actions";
import { workspaceAnnouncements } from "@ziffr/core/workspace-announcements";
import { WorkspaceAnnouncements } from "./announcements";
import { DeleteWorkspace } from "./delete-workspace";
import { workspaceDeletionNotice } from "@ziffr/core/workspace-deletion-request";

// Names for country and currency codes, in English like the rest of the app; the code itself where none is known.
const named = (codes: readonly string[], type: "region" | "currency") => {
  const names = new Intl.DisplayNames(["en"], { type });
  return codes.map((code) => ({ code, name: names.of(code) ?? code }));
};

export default async function WorkspaceSettingsPage() {
  const actor = await currentActor();
  // A Guest sees only what is shared with them: the menus offer them no Workspace pages, so the page refuses them too.
  if (actor.role === "guest") redirect("/metrics");
  const [name, time, profile, demo, year, numbers, answers, attainment, usage, quiet, encrypted, quickAdd] = await Promise.all([workspaceName(actor), workspaceClock(actor), workspaceProfile(actor), isDemo(), yearStartChoices(actor), workspaceNumberStyle(actor), workspaceAnswerLanguages(actor), workspaceAttainmentMethod(actor), sizeAndUsage(actor).catch(() => null), quietHours(actor), workspaceEncrypted(actor), workspaceQuickAdd(actor)]);
  // The default Retention is for Owners and Admins to read, and for Owners to set (spec 0033); everyone else sees no section.
  const retention = actor.role === "owner" || actor.role === "admin" ? await defaultRetention(actor) : null;
  // The limits Owners and Admins may lower for the Workspace (ticket #518); the demo shows none.
  const limits = (actor.role === "owner" || actor.role === "admin") && !demo ? await workspaceSettableLimits(actor) : null;
  // The Workspace's Announcements are for Owners and Admins to manage (spec 0054); the demo has none.
  const announcements = (actor.role === "owner" || actor.role === "admin") && !demo ? await workspaceAnnouncements(actor) : null;
  // Billing is the Owners' (spec 0081): who pays, an open offer, the Owners who could take it; the demo has none.
  const billing = actor.role === "owner" && !demo ? await billingScreen(actor) : null;
  // The running trial's own links, for its Owner (the downloads check that again): the line above the page is not there
  // for the person who has the upgrade box.
  const trial = actor.role === "owner" && !demo ? await trialStatus(actor.workspaceId) : null;
  // A waiting deletion and the way to ask for one: Owners and Admins; the demo has none.
  const waiting = (actor.role === "owner" || actor.role === "admin") && !demo ? await workspaceDeletionNotice(actor) : null;
  // Accepts Offers is for Owners (who change it) and Admins (who read it); null hides the section.
  // Shown while the gate is on, and also while the Workspace still accepts after the gate was closed, so its Owner can end that.
  const canSeeOffers = (actor.role === "owner" || actor.role === "admin") && !demo;
  const nowAccepts = canSeeOffers ? await workspaceAcceptsOffers(actor) : false;
  const acceptsOffers = canSeeOffers && (nowAccepts || (await offersAreOn())) ? nowAccepts : null;
  // The Organisation card is for its Organisation Admins on a hosted Installation; null hides it.
  const organisation = demo ? null : await organisationToRename(actor);
  const countryName =(c: string | null) => c && (new Intl.DisplayNames(["en"], { type: "region" }).of(c) ?? c);
  // The demo is shared by every visitor, so nobody changes it; the core refuses it too.
  const canEdit = !demo && (actor.role === "owner" || actor.role === "admin");
  return (
    <FormPage title="Workspace" sub={canEdit ? "The workspace's name, its day, when its year starts, how it writes and reads numbers and computes Attainment, and what kind of business it is." : demo ? "The demo can't be changed." : "Only Owners and Admins change these."}>
        <WorkspaceNameForm name={name} canEdit={canEdit} />
        {organisation && <OrganisationNameForm id={organisation.id} name={organisation.name} lastRename={organisation.lastRename} />}
        {/* About your business comes right after the name: the answers are what suggestions are made from (spec 0052). */}
        <WorkspaceProfileForm profile={profile} canEdit={canEdit} countries={named(COUNTRIES, "region").sort((a, b) => a.name.localeCompare(b.name, "en"))} currencies={named(CURRENCIES, "currency")} />
        {/* Size and usage: Owners and Admins only (spec 0029); the demo has no limit to show. */}
        {usage && !demo && <SizeAndUsage usage={usage} cloud={handoverOffered(actor) && billing?.billingOwner?.id === actor.personId} />}
        {trial && !trial.ended && <TrialLinks endsAt={trial.endsAt} keeps={trial.keeps} />}
        {billing && <BillingSection me={actor.personId} billingOwner={billing.billingOwner} pending={billing.pending} owners={billing.owners} />}
        {/* The demo is never scheduled: its clock is the pretend date on the Workflows page. */}
        {!demo && <WorkspaceClock timeZone={time.timeZone} runHour={time.runHour} weekStart={time.weekStart} canEdit={canEdit} />}
        {!demo && (
          <QuietHoursForm
            rule={quiet.workspace} inherited={null} own={false} canEdit={canEdit} workspaceTimeZone={quiet.workspaceTimeZone} save={setWorkspaceQuietHours}
            section={{ title: "Quiet hours", description: "The default for everyone who has set none of their own: no requests for numbers, reminders or Alerts at night or on the days you pick. They wait and go out when it ends." }}
          />
        )}
        <YearStartForm yearStart={year.yearStart} allowed={year.allowed} why={year.why} canEdit={canEdit} today={localTime(new Date(), time.timeZone).day} />
        <NumberStyleForm style={numbers.style} chosen={numbers.chosen} country={countryName(numbers.fromCountry)} canEdit={canEdit} />
        <AnswerLanguagesForm languages={answers.languages} options={Object.values(ANSWER_LANGUAGES).map(({ code, name }) => ({ code, name }))} chosen={answers.chosen} country={countryName(answers.fromCountry)} canEdit={canEdit} />
        <AttainmentMethodForm method={attainment} canEdit={canEdit} />
        {/* Nobody sends a value unasked in the demo, so it shows no switch for it. */}
        {!demo && <QuickAddForm on={quickAdd} canEdit={canEdit} />}
        {/* Accepts Offers (spec 0088): Owners change it, Admins read it; shown only where Offers are switched on, which they
            are not until Offers can be made (ZIFFR_OFFERS). */}
        {acceptsOffers !== null && <AcceptsOffersForm on={acceptsOffers} canEdit={actor.role === "owner"} />}
        {(actor.role === "owner" || actor.role === "admin") && !demo && <WorkspaceRetention retention={retention} canSet={actor.role === "owner"} />}
        {limits && <LimitsForm title="Limits" intro="What the people of this Workspace may do in a day or at most, within what this Installation allows. Lowering a limit never deletes or stops what exists: only what is new waits. Empty uses what the Installation allows." limits={limits} canEdit save={setWorkspaceSettableLimit} />}
        {announcements && <WorkspaceAnnouncements rows={announcements} />}
        {!demo && (actor.role === "owner" || actor.role === "admin") && <DeleteWorkspace name={name} isOwner={actor.role === "owner"} day={waiting ? new Date(waiting.runAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : null} />}
        {/* Owners only, in these words (spec 0028): no key, version or progress. */}
        {encrypted && <p className="text-sm text-muted-foreground">Encrypted with a key of its own. Deleting this Workspace destroys it.</p>}
    </FormPage>
  );
}
