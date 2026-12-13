// Emails (GLOSSARY: Emails, Prompt, Heads-up, Tip, Usage Digest, Alert): every kind of email Ziffr sends the signed-in
// person, with a switch for the optional ones and the reason beside those that cannot be stopped. Only ever their own
// choices, through the core with them as the Actor; the demo shows the page and changes nothing. A new kind of email
// belongs in one of the three lists here.
import Link from "next/link";
import { currentActor } from "@/lib/viewer";
import { isDemo } from "@/lib/auth";
import { myDeliverySettings } from "@ziffr/core/profile";
import { mailOn } from "@ziffr/core/mail";
import { myMailBlocked } from "@ziffr/core/ses-feedback";
import { headsUpSettings, mutedMetrics } from "@ziffr/core/heads-up-state";
import { tipChoice } from "@ziffr/core/tips";
import { FormPage, SettingsSection } from "@/components/page-templates";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { HeadsUpForm } from "./heads-up-form";
import { RequestsSwitch, UsageDigest } from "./switches";
import { TipsSwitch } from "./tips-switch";

const BUTTON = cn(buttonVariants({ variant: "outline" }), "max-md:min-h-11");

// Rules kept elsewhere are linked, never rebuilt here.
const ELSEWHERE = [
  { name: "Alerts and workflows that tell you", about: "Pause or remove them. Each such email also has its own stop link.", href: "/settings/alerts", button: "Your alerts" },
  { name: "Quiet hours", about: "Requests, reminders and alerts wait until they end.", href: "/settings/deliveries", button: "Your channels" },
];

const ALWAYS = [
  ["Sign-in", "Sign-in links and the confirmation of a new address: without them you cannot get in."],
  ["Security", "A chat app connected or disconnected, a webhook changed, a link misused: so you notice what you did not do."],
  ["Account, workspace and plan", "Deletion, a new Owner, a trial or plan ending, limits, trouble with this Ziffr’s mail: they change what you can use or keep."],
  ["Work that waits for you", "Questions, tasks, checklist items, approvals, replies, hand-overs, access requests, values entered for you, period summaries and workflow problems: someone relies on you seeing them."],
  ["Answers to what you did", "Replies to your emails and feedback, a link or test message you asked for."],
  ["Invitations, shares and release notices", "Somebody chose to send you them. Invitations and release notices carry their own stop link."],
  ["Welcome", "One email, once, when you join."],
] as const;

export default async function EmailsPage() {
  const actor = await currentActor();
  const [settings, demo, heads, muted, mail, tips, blocked] = await Promise.all([
    myDeliverySettings(actor), isDemo(), headsUpSettings(actor), mutedMetrics(actor), mailOn(),
    // A failed read hides only the Tips switch, not the whole page.
    tipChoice(actor).catch(() => ({ offered: false, wants: null })),
    myMailBlocked(actor.personId).catch(() => false),
  ]);
  return (
    <FormPage title="Emails" sub="Every kind of email Ziffr sends you, and which you can stop.">
      {blocked && <p role="status" className="max-w-[62ch] text-sm text-destructive">Mail to your address does not arrive, so Ziffr sends you only sign-in links and codes you ask for. An Installation Admin can lift this.</p>}
      <SettingsSection title="You can stop these" description={!demo && !mail ? "This Ziffr sends no email at the moment. Your choices are kept." : undefined}>
        <RequestsSwitch on={!settings.optedOut} canEdit={!demo} />
        <HeadsUpForm show={heads.show} byMessage={heads.byMessage} muted={muted} canEdit={!demo} />
        {tips.offered && <TipsSwitch on={tips.wants === true} />}
        {settings.usageDigest && <UsageDigest on={settings.usageDigest.on} canEdit={!demo} />}
      </SettingsSection>

      <SettingsSection title="Set up elsewhere">
        <ul className="divide-y divide-border">
          {ELSEWHERE.map((e) => (
            <li key={e.href} className="flex min-h-14 flex-wrap items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 flex-1 basis-48"><span className="font-medium">{e.name}</span><span className="block text-muted-foreground">{e.about}</span></span>
              <Link href={e.href} className={BUTTON}>{e.button}</Link>
            </li>
          ))}
        </ul>
      </SettingsSection>

      <SettingsSection title="Always sent">
        <dl className="space-y-3 text-sm">
          {ALWAYS.map(([name, why]) => (
            <div key={name}><dt className="font-medium">{name}</dt><dd className="text-muted-foreground">{why}</dd></div>
          ))}
        </dl>
      </SettingsSection>
    </FormPage>
  );
}
