// Your channels (spec 0006, ticket #95; GLOSSARY: Channel, Delivery Preference, Away, Quiet Hours, Prompt): where Ziffr
// reaches you, when and how you send it numbers; what is sent by email is chosen on the Emails page. Only your own; the Connections page keeps the
// team default and does the linking.
import Link from "next/link";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { myDeliverySettings, myProfile } from "@ziffr/core/profile";
import { mailOn } from "@ziffr/core/mail";
import { captureAddressState } from "@ziffr/core/capture-address";
import { quietHours } from "@ziffr/core/quiet-hours";
import { myStandIns, type MyStandIn } from "@ziffr/core/my-stand-ins";
import { slackConnection } from "@ziffr/core/slack-connection";
import { mySlackLink } from "@ziffr/core/slack-people";
import { telegramConnection } from "@ziffr/core/telegram-connection";
import { myTelegramLink } from "@ziffr/core/telegram-people";
import { myTeamsLink } from "@ziffr/core/teams-people";
import { teamsOffered } from "@ziffr/core/teams-api";
import { whatsAppChoiceOffered } from "@ziffr/core/whatsapp-send";
import { listOwnPersonalWebhooks } from "@ziffr/core/personal-webhooks";
import { workspaceName as nameOfWorkspace, workspaceQuickAdd } from "@ziffr/core/workspace-settings";
import { CONNECTORS } from "@ziffr/core/connectors/index";
import { FormPage, SettingsSection } from "@/components/page-templates";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { setMyQuietHours } from "@/app/settings-actions";
import { AwayDates } from "@/app/team/screen";
import { QuietHoursForm } from "../quiet-hours-form";
import { channelList, type Channel } from "./channels";
import { SendChoices } from "./form";
import { QuickAddAddress } from "./quick-add-address";
import { ChannelTest } from "@/app/connectors/channel-test";
import { channelTestsOf } from "@ziffr/core/channel-test";
import { isPracticeWorkspace } from "@ziffr/core/practice";

const BUTTON = cn(buttonVariants({ variant: "outline" }), "max-md:min-h-11");
const ROW = "flex min-h-14 items-center justify-between gap-3 py-2 text-sm";

function Row({ name, detail, children, below }: { name: string; detail: string; children: React.ReactNode; below?: React.ReactNode }) {
  return (
    <li>
      <div className={ROW}>
        <span className="min-w-0 [overflow-wrap:anywhere]"><span className="font-medium">{name}</span><span className="block text-muted-foreground">{detail}</span></span>
        <span className="shrink-0">{children}</span>
      </div>
      {below ? <div className="pb-3 text-sm">{below}</div> : null}
    </li>
  );
}

const list = (names: string[]) => new Intl.ListFormat("en-GB").format(names);
const some = (names: string[]) => list(names.length > 3 ? [...names.slice(0, 3), `${names.length - 3} more`] : names);

/** "While you're away" in words, naming only what the core said the person may see. */
function awayWords(standIns: MyStandIn[]): string {
  if (!standIns.length) return "While you’re away, requests meant for you go to your stand-in, where one is set for a metric.";
  const who = standIns.map((s) => `${s.name} for ${some(s.metrics)}`).join("; ");
  return `While you’re away, your ${standIns.length === 1 ? "stand-in is" : "stand-ins are"} asked: ${who}.`;
}

export default async function ChannelsPage() {
  const actor = await currentActor();
  const manages = actor.role === "owner" || actor.role === "admin";
  const [settings, demo, quiet, standIns, me, mail, slack, slackLink, telegram, telegramLink, teamsLink, whatsapp, quickAddOn] = await Promise.all([
    myDeliverySettings(actor), isDemo(), quietHours(actor), myStandIns(actor), myProfile(actor), mailOn(),
    slackConnection(actor), mySlackLink(actor), telegramConnection(actor), myTelegramLink(actor), myTeamsLink(actor), whatsAppChoiceOffered(actor), workspaceQuickAdd(actor),
  ]);
  const workspaceName = await nameOfWorkspace(actor);
  const channels = channelList({
    demo,
    email: me.email,
    mail,
    slack: { on: Boolean(slack.team), linked: slackLink },
    telegram: { on: telegram.enabled, linked: Boolean(telegramLink) },
    teams: teamsLink || (await teamsOffered(actor.workspaceId)) ? { on: Boolean(teamsLink), linked: Boolean(teamsLink?.linked) } : null,
    whatsapp: { on: whatsapp.team, linked: whatsapp.mine },
  });
  // Each channel the person can use gets its test button, with only their own state (not in the demo, not for a Guest).
  const tests = demo || actor.role === "guest" || (await isPracticeWorkspace(actor.workspaceId)) ? null : await channelTestsOf(actor);
  const usable = channels.filter((c) => c.state === "connected").map((c) => c.id);
  // A Guest and the demo have no Personal Webhooks.
  const hooks = demo || actor.role === "guest" ? null : await listOwnPersonalWebhooks(actor);
  // The demo takes no mail; a Practice Workspace answers with nothing to show.
  const byEmail = demo ? null : await captureAddressState(actor);
  const addressShown = Boolean(byEmail && (byEmail.since || byEmail.available || byEmail.why));
  const quickAdd = !demo && quickAddOn;
  const chats = usable.filter((c) => c === "slack" || c === "telegram" || c === "teams").map((c) => CONNECTORS[c].label);
  const right = (c: Channel) => c.state === "connected" ? <Badge variant="outline">{demo ? "Example" : "Connected"}</Badge>
    : c.state === "connect" ? <Link href={`/connectors/apps/${c.id}`} className={BUTTON} aria-label={`Connect ${CONNECTORS[c.id].label}`}>Connect</Link>
    : manages ? <Link href={`/connectors/apps/${c.id}`} className={BUTTON} aria-label={`Set up ${CONNECTORS[c.id].label}`}>Set it up</Link>
    : <span className="text-sm text-muted-foreground">Ask an Admin</span>;
  return (
    <FormPage title="Your channels" sub="Where Ziffr reaches you, and when.">
      <SettingsSection title="How Ziffr reaches you" description="Applies in all your Workspaces.">
        <SendChoices viewer={actor.personId} account={settings.account} mine={settings.mine} team={settings.team} usable={usable} workspaceName={workspaceName} differs={!demo} />
        <div>
          <h3 className="text-sm font-semibold">Connected here</h3>
          <p className="text-sm text-muted-foreground">Only channels connected in this Workspace are listed above; connecting another one is done for each Workspace.</p>
          <ul className="divide-y divide-border">
            {channels.map((c) => <Row key={c.id} name={CONNECTORS[c.id].label} detail={c.detail} below={tests && c.state !== "off" ? <ChannelTest channel={c.id} connected={c.state === "connected"} row={tests.find((t) => t.channel === c.id) ?? null} /> : null}>{right(c)}</Row>)}
          </ul>
        </div>
        {hooks && (hooks.allowed || hooks.webhooks.length > 0) && (
          <div>
            <h3 className="text-sm font-semibold">Other systems</h3>
            {hooks.webhooks.length > 0 && (
              <ul className="divide-y divide-border">
                {hooks.webhooks.map((w) => (
                  <Row key={w.id} name={w.name} detail={`Personal webhook${!w.enabled ? ", switched off" : w.paused ? ", paused" : ""}`}>
                    <Link href="/settings/your-webhooks" className={BUTTON} aria-label={`Manage ${w.name}`}>Manage</Link>
                  </Row>
                ))}
              </ul>
            )}
            {hooks.allowed && <p className="text-sm">Want tasks in another system? <Link href="/settings/your-webhooks" className="inline-block py-3 font-medium underline underline-offset-4">Set up a webhook</Link></p>}
          </div>
        )}
      </SettingsSection>

      <SettingsSection title="When">
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Quiet hours</h3>
          <p className="text-sm text-muted-foreground">Requests, reminders and alerts wait until quiet hours end. Due dates don’t move.</p>
          <QuietHoursForm rule={quiet.mine} inherited={quiet.workspace} own canEdit={!demo} workspaceTimeZone={quiet.workspaceTimeZone} save={setMyQuietHours} />
        </div>
        <div className="space-y-2 border-t border-border pt-3">
          <h3 className="text-sm font-semibold">Away</h3>
          <p className="text-sm text-muted-foreground">{awayWords(standIns)}</p>
          <AwayDates userId={actor.personId} current={settings.away ?? undefined} can />
        </div>
      </SettingsSection>

      <SettingsSection title="What Ziffr sends by email" description={settings.optedOut ? "You stopped requests for numbers by email." : "See every kind of email, and stop the optional ones."}>
        <div><Link href="/settings/emails" className={BUTTON}>Email preferences</Link></div>
      </SettingsSection>

      {(quickAdd || addressShown) && (
        <SettingsSection title="Send numbers to Ziffr" description={`You don’t have to wait to be asked.${quickAdd && chats.length ? ` Write something like “Orders 128” to Ziffr in ${new Intl.ListFormat("en-GB", { type: "disjunction" }).format(chats)}.` : ""}`}>
          <ul className="divide-y divide-border">
            {byEmail && addressShown && <QuickAddAddress has={byEmail.since !== null} available={byEmail.available} why={byEmail.why} />}
            {quickAdd && (
              <Row name="In the app" detail="Type or paste a value">
                <Link href="/send" className={BUTTON}>Send a value</Link>
              </Row>
            )}
          </ul>
        </SettingsSection>
      )}
    </FormPage>
  );
}
