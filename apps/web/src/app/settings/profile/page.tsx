// Your profile (spec 0006, ticket #94): your name and colour, the address you signed in with, and signing out. The
// reference screen for a settings form (spec 0079): one card per matter, each with its own Save.
import { currentActor } from "@/lib/viewer";
import { isDemo, signedIn } from "@/lib/auth";
import { myProfile, PERSON_COLORS } from "@ziffr/core/profile";
import { FormPage, SettingsSection } from "@/components/page-templates";
import { ProfileForm } from "./form";
import { myBusinessFunction } from "@ziffr/core/business-function";
import { BusinessFunctionForm } from "./business-function-form";
import { mySettableLimits } from "@ziffr/core/limits";
import { LimitsForm } from "@/components/limits-form";
import { setMySettableLimit } from "@/app/settings-actions";
import { myAccountDeletion, planAccountDeletion } from "@ziffr/core/account-deletion";
import { adminSuccessors } from "@ziffr/core/organisation-people";
import { DeleteAccountForm } from "./delete-account-form";
import { MyDataDownload } from "@/components/my-data-download";
import { PersonMove } from "@/components/person-move";
import { mySpreadsheetLinks, spreadsheetLinksOn } from "@ziffr/core/spreadsheet-links";
import { MySpreadsheetLinks } from "./spreadsheet-links";
import { practiceWorkspaceState } from "@ziffr/core/practice-workspace";
import { PracticeWorkspaceSection } from "@/app/installation/practice-workspace";
import { myDeveloperTools } from "@ziffr/core/profile";
import { DeveloperToolsSwitch } from "./developer-tools-switch";

export default async function ProfilePage() {
  const actor = await currentActor();
  const [me, demo] = await Promise.all([myProfile(actor), isDemo()]);
  // The proven address of the session, the one rule sign-in uses; the demo has no session and shows its made-up one.
  // Your own limits (ticket #518); the demo's visitors share one person, so it shows none.
  const limits = demo ? null : await mySettableLimits(actor);
  // Your own function only; a Guest has none to give and the demo holds none.
  const fn = demo || actor.role === "guest" ? undefined : await myBusinessFunction(actor);
  // Deleting your account (spec 0071): not in the demo, whose people are made up.
  const [plan, waiting] = demo ? [null, null] : await Promise.all([planAccountDeletion(actor), myAccountDeletion(actor)]);
  // Only where the plan says so: nobody else is shown the people of an Organisation here.
  const successors = plan?.onlyAdminOf.length ? await adminSuccessors(actor) : [];
  // Your own data as one file: not in the demo.
  // Your own Spreadsheet Links (spec 0092): none in the demo or where an Owner switched them off, which ended them all.
  const spreadsheets = !demo && (await spreadsheetLinksOn(actor)) ? await mySpreadsheetLinks(actor) : null;
  // Your own Practice Workspace (spec 0063): every real person has the section; a Guest only, or the demo, none.
  const practice = demo || actor.role === "guest" ? null : await practiceWorkspaceState({ personId: actor.personId }).catch(() => null);
  // Your own "Developer tools" switch: not for a Guest, not in the demo.
  const developer = demo || actor.role === "guest" ? null : await myDeveloperTools(actor);
  const email = demo ? me.email : ((await signedIn())?.verifiedEmail ?? null);
  return (
    <FormPage title="Your profile" sub="How others see you in every workspace you belong to.">
      <ProfileForm name={me.name} color={me.color} colors={[...PERSON_COLORS]} email={email} demo={demo} />
      {developer !== null && <DeveloperToolsSwitch on={developer} />}
      {fn !== undefined && <BusinessFunctionForm value={fn} />}
      {limits && <LimitsForm title="Your limits" intro="How much of this Workspace's messages and look-back you want. You can only go lower than what the Workspace allows. Empty follows the Workspace." limits={limits} canEdit save={setMySettableLimit} />}
      {spreadsheets && <MySpreadsheetLinks links={spreadsheets} />}
      {!demo && <SettingsSection title="Your data"><MyDataDownload /></SettingsSection>}
      {!demo && <SettingsSection title="Move your settings"><PersonMove /></SettingsSection>}
      {practice && <PracticeWorkspaceSection state={practice} app={null} />}
      {plan && <DeleteAccountForm plan={plan} successors={successors} waiting={waiting ? (waiting.path === "now" ? "now" : new Date(waiting.runAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })) : null} />}
    </FormPage>
  );
}
