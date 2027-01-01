// Your settings (spec 0006, ticket #94; spec profile-short-list): one short list of the person's own matters, each
// showing what it is set to and opening its form in a Slide-over. A matter a person may not have is left out here.
import { currentActor } from "@/lib/viewer";
import { isDemo, signedIn } from "@/lib/auth";
import { myProfile, PERSON_COLORS } from "@ziffr/core/profile";
import { FormPage } from "@/components/page-templates";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ProfileForm } from "./form";
import { myBusinessFunction } from "@ziffr/core/business-function";
import { BUSINESS_FUNCTION_LABELS } from "@ziffr/pack/business-functions";
import { BusinessFunctionForm } from "./business-function-form";
import { mySettableLimits } from "@ziffr/core/limits";
import { LimitsForm } from "@/components/limits-form";
import { setMySettableLimit } from "@/app/settings-actions";
import { myAccountDeletion, planAccountDeletion } from "@ziffr/core/account-deletion";
import { DeleteAccountForm } from "./delete-account-form";
import { MyDataDownload } from "@/components/my-data-download";
import { PersonMove } from "@/components/person-move";
import { mySpreadsheetLinks, spreadsheetLinksOn } from "@ziffr/core/spreadsheet-links";
import { MySpreadsheetLinks } from "./spreadsheet-links";
import { practiceWorkspaceState } from "@ziffr/core/practice-workspace";
import { PracticeWorkspaceSection } from "@/app/installation/practice-workspace";
import { myDeveloperTools } from "@ziffr/core/profile";
import { DeveloperToolsSwitch } from "./developer-tools-switch";
import { SettingsSection } from "@/components/page-templates";
import { SettingsList, type SettingsRow } from "./settings-list";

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
  // Your own data as one file: not in the demo.
  // Your own Spreadsheet Links (spec 0092): none in the demo or where an Owner switched them off, which ended them all.
  const spreadsheets = !demo && (await spreadsheetLinksOn(actor)) ? await mySpreadsheetLinks(actor) : null;
  // Your own Practice Workspace (spec 0063): every real person has the section; a Guest only, or the demo, none.
  const practice = demo || actor.role === "guest" ? null : await practiceWorkspaceState({ personId: actor.personId }).catch(() => null);
  // Your own "Developer tools" switch: not for a Guest, not in the demo.
  const developer = demo || actor.role === "guest" ? null : await myDeveloperTools(actor);
  const email = demo ? me.email : ((await signedIn())?.verifiedEmail ?? null);
  const until = waiting ? (waiting.path === "now" ? "now" : new Date(waiting.runAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })) : null;

  const about: SettingsRow[] = [
    {
      id: "name", label: "Name and colour",
      value: <><span aria-hidden className="size-4 shrink-0 rounded-full" style={{ background: me.color }} />{me.name}</>,
      panel: { description: "How colleagues see you.", hideHeading: true, content: <ProfileForm name={me.name} color={me.color} colors={[...PERSON_COLORS]} demo={demo} /> },
    },
    ...(fn !== undefined ? [{
      id: "job", label: "Your job here",
      value: fn ? BUSINESS_FUNCTION_LABELS[fn] : "Not said",
      panel: { description: "So we can suggest numbers that fit. Your Workspace's Owners and Admins can see it.", hideHeading: true, content: <BusinessFunctionForm value={fn} /> },
    }] : []),
    {
      id: "sign-in", label: "Sign-in address",
      hint: demo ? "A made-up address: the demo sends no email." : email ? "The address you signed in with. It cannot be changed here." : "You signed in a way that does not prove an address.",
      value: email ?? "No proven address",
    },
  ];
  const limitRows: SettingsRow[] = limits ? [{
    id: "limits", label: "Messages and calendar",
    value: limits.some((l) => l.set !== null) ? "Turned down" : "Standard",
    panel: { description: "Turn these down if it is too much.", hideHeading: true, content: <LimitsForm title="Your limits" intro="You can only go lower than what the Workspace allows. Empty follows the Workspace." limits={limits} canEdit save={setMySettableLimit} /> },
  }] : [];
  const data: SettingsRow[] = [
    ...(spreadsheets ? [{
      id: "spreadsheet-links", label: "Spreadsheet connections",
      value: spreadsheets.length ? `${spreadsheets.length} active` : "None",
      panel: { description: "Spreadsheets that get your numbers automatically. Switch one off if its address got around.", content: <MySpreadsheetLinks links={spreadsheets} /> },
    }] : []),
    ...(!demo ? [{
      id: "data", label: "Download or move",
      panel: {
        content: (
          <>
            <SettingsSection title="Your data"><MyDataDownload /></SettingsSection>
            <SettingsSection title="Take your settings to another Ziffr" description="Ziffr calls this a Person Move."><PersonMove /></SettingsSection>
          </>
        ),
      },
    }] : []),
  ];
  const more: SettingsRow[] = [
    ...(practice ? [{
      id: "practice", label: "Practice with example data",
      value: practice.refused ? "Not available" : !practice.workspace ? "Not set up" : practice.workspace.ready ? "Ready" : "Being set up",
      panel: { content: <PracticeWorkspaceSection state={practice} app={null} /> },
    }] : []),
    ...(developer !== null ? [{
      id: "developer", label: "Tools for developers",
      value: developer ? "On" : "Off",
      panel: { description: "Only if you connect programs to Ziffr.", content: <DeveloperToolsSwitch on={developer} /> },
    }] : []),
  ];
  const remove: SettingsRow | null = plan ? {
    id: "delete-account", label: "Delete my account",
    panel: { title: "Delete your account", description: "Your sign-in and your details. Workspaces are not deleted with it, except those you are alone in.", hideHeading: true, content: <DeleteAccountForm plan={plan} waiting={until} /> },
  } : null;
  return (
    <FormPage title="Your settings" sub="Only yours. Your name and colour are what colleagues see.">
      {until && (
        <Alert role="status">
          <AlertDescription>{until === "now" ? "Your account is being deleted." : `Your account will be deleted on ${until}. You can keep it until then with Keep my account at the top of any page.`}</AlertDescription>
        </Alert>
      )}
      <SettingsList
        demo={demo}
        remove={remove}
        groups={[
          { title: "About you", rows: about },
          { title: "How much Ziffr sends and shows you", rows: limitRows },
          { title: "Your data", rows: data },
          { title: "More", rows: more },
        ]}
      />
    </FormPage>
  );
}
