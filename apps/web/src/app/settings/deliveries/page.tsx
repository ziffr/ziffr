// Your Deliveries (spec 0006, ticket #95; GLOSSARY: Delivery Preference, Away, Prompt): where Ziffr reaches you,
// whether by email, and when you are away. Only your own; the Connectors page keeps the team default.
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { myDeliverySettings } from "@ziffr/core/profile";
import { mailOn } from "@ziffr/core/mail";
import { captureAddressState } from "@ziffr/core/capture-address";
import { FormPage } from "@/components/page-templates";
import { quietHours } from "@ziffr/core/quiet-hours";
import { setMyQuietHours } from "@/app/settings-actions";
import { QuietHoursForm } from "../quiet-hours-form";
import { headsUpSettings, mutedMetrics } from "@ziffr/core/heads-up-state";
import { DeliveriesForm } from "./form";
import { HeadsUpForm } from "./heads-up-form";
import { whatsAppChoiceOffered } from "@ziffr/core/whatsapp-send";
import { teamsPreview } from "@ziffr/core/teams-api";
import { QuickAddAddress } from "./quick-add-address";

export default async function DeliveriesPage() {
  const actor = await currentActor();
  const [mine, demo, quiet, heads, muted] = await Promise.all([myDeliverySettings(actor), isDemo(), quietHours(actor), headsUpSettings(actor), mutedMetrics(actor)]);
  // The demo takes no mail; a Practice Workspace answers with nothing to show.
  const byEmail = demo ? null : await captureAddressState(actor);
  return (
    <FormPage title="Your Deliveries" sub="Where Ziffr sends you questions, tasks, reminders and replies, and when someone else is asked instead.">
      <DeliveriesForm offerWhatsApp={(await whatsAppChoiceOffered(actor)).mine} offerTeams={teamsPreview()} viewer={actor.personId} mine={mine.mine} team={mine.team} optedOut={mine.optedOut} away={mine.away} usageDigest={mine.usageDigest} email={!demo && (await mailOn())} />
      {byEmail && (byEmail.since || byEmail.available || byEmail.why) && <QuickAddAddress has={byEmail.since !== null} available={byEmail.available} why={byEmail.why} />}
      <HeadsUpForm show={heads.show} byMessage={heads.byMessage} muted={muted} canEdit={!demo} />
      <QuietHoursForm
        rule={quiet.mine} inherited={quiet.workspace} own canEdit={!demo} workspaceTimeZone={quiet.workspaceTimeZone} save={setMyQuietHours}
        section={{ title: "Quiet hours", description: "No requests for numbers, reminders or Alerts at night or on the days you pick. They wait and are sent when your quiet hours end. A Due Date does not move." }}
      />
    </FormPage>
  );
}
