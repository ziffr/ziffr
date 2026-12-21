"use client";
// The Installation settings page (spec 0025; GLOSSARY: Installation Settings, Installation Admin): one section per
// thing the Installation talks to, its Installation Admins and what was changed. It gets no secret value from the
// server, only whether one is set and at most its last four characters; the core checks every change again.
import { useEffect, useState, useTransition } from "react";
import { NativeSelect } from "@/components/ui/native-select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { repliesStanding, type RepliesWay } from "@/lib/replies-standing";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RelativeTime } from "@/components/relative-time";
import { addInstallationAdmin, checkTelegram, makeInboundSecret, removeInstallationAdmin, resetAdminSecondFactor, replyTestStatus, saveInstallationSettings, receiveTestEmail, confirmMailServerName, liftMailBlock, sendTestEmail, startReplyTest, startTelegramTest, telegramTestStatus } from "@/app/installation-actions";
import type { MxView, ReplyTestStatus } from "@ziffr/core/installation-replies";
import type { TelegramTestStatus } from "@ziffr/core/installation-telegram-test";
import type { InstallationAdminRow } from "@ziffr/core/installation-admins";
import type { InstallationSettingsView, MailServerNameView, SectionView, SettingView, SlackSetupView } from "@ziffr/core/installation-settings";
import type { WorkspaceLimitRow } from "@ziffr/core/workspace-limits-admin";
import type { UsageDay, UsageKeyInfo } from "@ziffr/core/installation-usage";
import { panelPath } from "@/lib/panel-routes";
import { WorkspaceLimits } from "./workspace-limits";
import { UsageSection } from "./usage";
import { AnnouncementsSection, type AnnouncementsKind } from "@/components/announcements-editor";
import { createInstallationAnnouncement, deleteInstallationAnnouncement, setInstallationAnnouncementActive, updateInstallationAnnouncement } from "@/app/installation-actions";
import { INSTALLATION_ANNOUNCEMENTS_ACTIVE_MAX } from "@ziffr/core/announcement-rules";
import type { InstallationAnnouncementRow } from "@ziffr/core/installation-announcements";

// The Installation's Announcements: two more fields than a Workspace's, and its own server actions.
const INSTALLATION_ANNOUNCEMENTS: AnnouncementsKind = {
  activeMax: INSTALLATION_ANNOUNCEMENTS_ACTIVE_MAX, installation: true,
  intro: "One plain line above every screen, for a maintenance window or anything else everyone should read.",
  create: createInstallationAnnouncement, update: updateInstallationAnnouncement, setActive: setInstallationAnnouncementActive, remove: deleteInstallationAnnouncement,
};
type Result = { error: string } | { ok: true; message?: string; warning?: string };

/** Runs an action and says how it went; true when it worked, also when part of it needs attention. */
async function report(p: Promise<Result>, done: string): Promise<boolean> {
  const r = await p;
  if ("error" in r) { toast.error("Not done", { description: r.error }); return false; }
  if (r.warning) toast.warning(r.message ?? done, { description: r.warning, duration: 15_000 });
  else toast.success(r.message ?? done);
  return true;
}

/** A word for how a section stands, never a coloured dot alone. */
function Standing({ section }: { section: SectionView }) {
  // A section with a reason below it (a bot Telegram cannot send answers through, say) is not merely unset.
  // The demo not offered is a choice, not a fault.
  const word = section.working ? "Working" : !section.ready ? "Set on the server for now" : section.id === "demo" ? "Off" : section.detail ? "Not working" : "Not set up";
  return <StandingWord word={word} working={section.working} />;
}

/** The word itself, pressed where it works. */
function StandingWord({ word, working }: { word: string; working: boolean }) {
  return <span className={working ? "pressed text-xs" : "inline-flex items-center rounded-[var(--radius-control)] border border-[var(--border)] px-1.5 text-xs text-[var(--foreground)]"}>{word}</span>;
}

/** What the Replies section shows beside its form: the replies domain's MX records now, and the latest test. */
type RepliesView = { mx: MxView | null; test: ReplyTestStatus };

/** The sections of the settings that a page holds, in the order of `ids`, each with the extra data it needs. The
 * server page loads only the data of the sections it shows (spec 0084 B1); every section still gets no secret value. */
export function SettingsSections({ ids, view, limits, replies, usage, feedback }: { ids: string[]; view: InstallationSettingsView; feedback?: { at: string; words: string }[]; limits?: WorkspaceLimitRow[]; replies?: RepliesView; usage?: { key: UsageKeyInfo | null; days: UsageDay[]; leaveOut: { workspaceId: string; name: string }[] } }) {
  // The Mailbox has no section of its own on the page: it is one of the two ways inside Replies by email (#2186).
  const mailbox = view.sections.find((s) => s.id === "mailbox");
  const shown = ids.flatMap((id) => view.sections.filter((s) => s.id === id && !(id === "mailbox" && ids.includes("replies"))));
  return (
    <div className="phone-fields min-w-0 space-y-12">
      {shown.map((s) => s.id === "replies" && replies && mailbox
        ? <RepliesByEmail key={s.id} section={s} mailbox={mailbox} replies={replies} view={view} />
        : <Section key={s.id} feedback={s.id === "feedback" ? feedback : undefined} section={s} canSeal={view.canSeal} slack={s.id === "slack" ? view.slack : undefined} siteUrl={view.siteUrl} limits={s.id === "limits" ? limits : undefined} usage={s.id === "usage" && usage ? { key: usage.key, days: usage.days, workspaces: usage.leaveOut } : undefined} />)}
    </div>
  );
}

/** The Announcements editor on its own page. */
export function InstallationAnnouncements({ rows }: { rows: InstallationAnnouncementRow[] }) {
  return <AnnouncementsSection rows={rows} kind={INSTALLATION_ANNOUNCEMENTS} />;
}

/** The Installation Admins: who they are, adding one by address, removing one added here. */
export function AdminsSection({ admins }: { admins: InstallationAdminRow[] }) {
  const [email, setEmail] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const removable = admins.filter((a) => a.from === "page").length;
  const serverNamed = admins.some((a) => a.from === "server");
  return (
    <section id="admins" aria-labelledby="admins-heading" className="scroll-mt-20 space-y-3">
      <h2 id="admins-heading" className="text-lg font-medium">Installation Admins</h2>
      <p className="max-w-[62ch] text-sm text-muted-foreground">They run this Ziffr: they see these pages and change what it talks to. They see Users and, of each Workspace, its name, Owners, kind and counts, never what a Workspace holds. Owners of Workspaces are not Installation Admins by being Owners.</p>
      <ul className="divide-y divide-border rounded-[var(--radius-card,0.5rem)] border border-border text-sm">
        {admins.map((a) => (
          <li key={`${a.from}-${a.personId ?? a.email}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
            <span className="font-medium">{a.name}{a.you && <span className="font-normal text-muted-foreground"> (you)</span>}</span>
            {a.email && a.email !== a.name && <span className="text-muted-foreground">{a.email}</span>}
            <span className="ml-auto text-xs text-muted-foreground">{a.from === "server" ? "Named on the server" : a.addedAt ? <>Added <RelativeTime at={a.addedAt} /></> : null}</span>
            {a.personId && !a.you && (
              <Button
                type="button" size="sm" variant="outline" disabled={pending}
                title="They lost their authenticator app and their recovery codes. Needs a new code of yours."
                onClick={() => {
                  if (!window.confirm(`Reset the second factor of ${a.name}? Their authenticator app and recovery codes stop working, and they are emailed.`)) return;
                  start(async () => { await report(resetAdminSecondFactor(a.personId!), `The second factor of ${a.name} was reset.`); });
                }}
              >Reset second factor</Button>
            )}
            {a.from === "page" && a.personId && (
              <Button
                type="button" size="sm" variant="outline"
                disabled={pending || (removable <= 1 && !serverNamed)}
                title={removable <= 1 && !serverNamed ? "The last Installation Admin stays. Add another one first." : undefined}
                onClick={() => {
                  if (a.you && !window.confirm("Remove yourself? You will no longer see this page.")) return;
                  start(async () => { if (await report(removeInstallationAdmin(a.personId!), `${a.name} is no Installation Admin any more.`)) router.refresh(); });
                }}
              >Remove</Button>
            )}
          </li>
        ))}
      </ul>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => { if (await report(addInstallationAdmin(email), "Added.")) { setEmail(""); router.refresh(); } });
        }}
      >
        <label className="min-w-0 flex-1 text-xs text-muted-foreground">Add someone who has signed in here, by their email address
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} className="mt-1" />
        </label>
        <Button type="submit" variant="outline" disabled={pending || !email.trim()}>Add</Button>
      </form>
    </section>
  );
}

/** One section: what it is for, how it stands, and its form when the page can set it up yet. Slack gets its steps
 * around the form: make the app from the manifest, then what Slack has checked and what comes next. */
function Section({ section, canSeal, slack, siteUrl, limits, usage, feedback }: { feedback?: { at: string; words: string }[]; section: SectionView; canSeal: boolean; slack?: SlackSetupView; siteUrl: string | null; limits?: WorkspaceLimitRow[]; usage?: { key: UsageKeyInfo | null; days: UsageDay[]; workspaces: { workspaceId: string; name: string }[] } }) {
  return (
    <section id={section.id} aria-labelledby={`${section.id}-heading`} className="scroll-mt-20 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={`${section.id}-heading`} className="text-lg font-medium">{section.title}</h2>
        <Standing section={section} />
      </div>
      <p className="max-w-[62ch] text-sm text-muted-foreground">{section.purpose}</p>
      {section.detail && <p className="text-sm">{section.detail}</p>}
      {slack && <SlackCreateApp slack={slack} siteUrl={siteUrl} />}
      {usage && (() => {
        const setting = section.settings.find((x) => x.name === "ZIFFR_USAGE_EXCLUDE_WORKSPACE");
        return <UsageSection keyInfo={usage.key} days={usage.days} workspaces={usage.workspaces} excluded={setting?.value ?? null} excludedFromServer={setting?.source === "server"} />;
      })()}
      {usage ? null : section.ready
        ? <SectionForm section={section} canSeal={canSeal} />
        : <p className="max-w-[62ch] text-sm">This page cannot set it up yet. Until it can, it is set in the server&apos;s environment, as the self-hosting guide says.</p>}
      {section.id === "mail" && <LiftMailBlock />}
      {slack && <SlackChecked slack={slack} section={section} />}
      {limits && <WorkspaceLimits rows={limits} pinned={section.settings.some((x) => x.source === "cloud")} />}
      {section.settings.some((x) => x.name === "ZIFFR_FEEDBACK_MODE") && <p className="text-sm"><a href={panelPath("feedback")} className="underline underline-offset-2">Feedback waiting for review</a></p>}
      {feedback && <FeedbackWords words={feedback} />}
    </section>
  );
}

/** What saving the other way would change, said before anything is saved. The Mailbox wins wherever it is set up
 * (`replyAddress`), while forwarded replies are still taken as long as the domain and secret are saved. */
function switchingWords(way: RepliesWay, replies: SectionView, mailbox: SectionView): string | null {
  if (way === "mailbox" && replies.working && !mailbox.working) return "Replies come by forwarding now. Once the mailbox's address, host, user and password are saved, emails sent from then on are answered to the mailbox. Keep the forwarding settings: replies to earlier emails still arrive through them. Replies by mailbox wait for the person to confirm them until you confirm the mail server's name.";
  if (way === "forward" && mailbox.working) return "A mailbox is set up, and it wins: emails are answered to the mailbox, whatever is saved here. To change to forwarding, save the domain and signing secret, then remove the mailbox's values under A mailbox. Replies to emails already sent to the mailbox are then no longer read. Replies forwarded to the domain are taken either way.";
  return null;
}

/** One choice of the two ways, with the whole row as its target. */
function WayChoice({ value, title, note }: { value: RepliesWay; title: string; note: string }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border border-border p-3 has-[[data-checked]]:border-primary">
      <RadioGroupItem value={value} className="mt-0.5" />
      <span className="min-w-0"><span className="block font-medium">{title}</span><span className="block text-xs text-muted-foreground">{note}</span></span>
    </label>
  );
}

/** Replies by email: one status, a choice between the Mailbox and the signed forward, and only the chosen one's
 * fields and test. Choosing saves, removes and changes nothing; both stay mounted so typed text is not lost. */
function RepliesByEmail({ section, mailbox, replies, view }: { section: SectionView; mailbox: SectionView; replies: RepliesView; view: InstallationSettingsView }) {
  const mailWorks = view.sections.some((s) => s.id === "mail" && s.working);
  const standing = repliesStanding(section, mailbox, mailWorks);
  const [way, setWay] = useState<RepliesWay>(standing.way);
  const [pending, start] = useTransition();
  const router = useRouter();
  const switching = switchingWords(way, section, mailbox);
  // The core's warning about senders where replies work; where they do not, what the chosen way still needs.
  const detail = standing.working ? (standing.word === "Working by mailbox" ? mailbox.detail : section.detail)
    : standing.word === "Off" ? "Replies by email are off. Start with A mailbox."
    : !mailWorks ? "Needs Mail first: replies answer emails Ziffr sent."
    : way === "mailbox" ? mailbox.detail : section.detail;
  return (
    <section id="replies" aria-labelledby="replies-heading" className="scroll-mt-20 space-y-3">
      {/* Old links to the Mailbox's own section land here. */}
      <span id="mailbox" className="block scroll-mt-20" />
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="replies-heading" className="text-lg font-medium">{section.title}</h2>
        <StandingWord word={standing.word} working={standing.working} />
      </div>
      <p className="max-w-[62ch] text-sm text-muted-foreground">{section.purpose}</p>
      {detail && <p className="max-w-[62ch] text-sm">{detail}</p>}
      <RadioGroup aria-label="How replies come back" value={way} onValueChange={(v) => setWay(v === "forward" ? "forward" : "mailbox")} className="max-w-xl text-sm">
        <WayChoice value="mailbox" title="A mailbox" note="Simple, recommended if you host Ziffr yourself. Ziffr reads one mailbox that is only for it." />
        <WayChoice value="forward" title="Forwarding by a mail provider" note="Advanced. Your provider forwards each reply to Ziffr, signed." />
      </RadioGroup>
      {switching && <p role="status" className="max-w-[62ch] text-sm">{switching}</p>}
      <div hidden={way !== "mailbox"} className="space-y-3">
        <p className="max-w-[62ch] text-sm text-muted-foreground">{mailbox.purpose}</p>
        <SectionForm section={mailbox} canSeal={view.canSeal} />
        <Button type="button" variant="outline" disabled={pending || !mailWorks || !mailbox.working}
          onClick={() => start(async () => { await report(receiveTestEmail(), "Arrived."); router.refresh(); })}>
          Receive a test email
        </Button>
        <p className="max-w-[62ch] text-xs text-muted-foreground">Sends the saved mailbox a message and reads it back. It is offered once mail and the mailbox are saved.</p>
        {view.mailServerName && (mailbox.working || view.mailServerName.confirmed) && <MailServerName name={view.mailServerName} />}
      </div>
      <div hidden={way !== "forward"} className="space-y-3">
        <SectionForm section={section} canSeal={view.canSeal} />
        <RepliesSetup replies={replies} section={section} siteUrl={view.siteUrl} canSeal={view.canSeal} mailboxSet={mailbox.working} />
      </div>
    </section>
  );
}

/** What people said was missing, newest first and without names; the words are people's, shown as text only. */
function FeedbackWords({ words }: { words: { at: string; words: string }[] }) {
  if (!words.length) return <p className="max-w-[62ch] text-sm text-muted-foreground">Nobody has said what is missing yet.</p>;
  return (
    <ul className="max-w-[62ch] divide-y divide-[var(--border)] text-sm" aria-label="What people said is missing">
      {words.map((w, i) => (
        <li key={i} className="py-2"><span className="block text-xs text-muted-foreground">{w.at.slice(0, 10)}</span><span className="whitespace-pre-wrap break-words">{w.words}</span></li>
      ))}
    </ul>
  );
}

/** The Slack app's icon to download, for the app's Basic Information page. Same file wherever the app is made. */
function SlackIcon() {
  return (
    <p className="text-muted-foreground">
      An icon for the app, under Display Information on the same page: <a href="/brand/ziffr-slack-app.png" download className="underline underline-offset-2">Download the Slack app icon</a>.
    </p>
  );
}

/** Step one for Slack: a button that opens Slack's "Create app" with Ziffr's manifest filled in for this address. */
function SlackCreateApp({ slack, siteUrl }: { slack: SlackSetupView; siteUrl: string | null }) {
  if (!slack.createAppLink) {
    return <div className="max-w-[62ch] space-y-2 text-sm"><p>Slack only talks to an https address. Set ZIFFR_SITE_URL on the server to this Ziffr&apos;s https address{siteUrl ? <> (it is <span className="font-mono text-xs">{siteUrl}</span> now)</> : null}, then make the app here.</p><SlackIcon /></div>;
  }
  return (
    <div className="max-w-[62ch] space-y-2 text-sm">
      <p>1. Make the app: Slack opens with Ziffr&apos;s manifest already filled in for this address. Pick the Slack workspace that owns the app, then choose Create.</p>
      <a href={slack.createAppLink} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline" })}>Create the Slack app</a>
      <p>2. On the app&apos;s Basic Information page, under App Credentials, copy the three values into the fields below and save.</p>
      <SlackIcon />
    </div>
  );
}

/** Step three for Slack: whether Slack reached the events address with the signing secret saved, and what comes next. */
function SlackChecked({ slack, section }: { slack: SlackSetupView; section: SectionView }) {
  const signing = section.settings.find((x) => x.name === "ZIFFR_SLACK_SIGNING_SECRET");
  if (!signing || signing.source === "none") return null;
  return (
    <div className="max-w-[62ch] space-y-2 text-sm">
      {slack.eventsCheckedAt
        ? <p role="status">Slack has checked the events address: it reached this Ziffr, signed with this signing secret, <RelativeTime at={slack.eventsCheckedAt} />.</p>
        // Numbered only when steps 1 and 2 show above it, which needs an https address.
        : <p role="status">{slack.createAppLink ? "3. " : ""}Slack has not reached the events address with this signing secret yet. In Slack, open the app&apos;s App Manifest page and choose Verify next to the events address, then reload this page. Slack tried once when the app was made, before Ziffr knew the secret.</p>}
      <p className="text-muted-foreground">Slack cannot check the Client ID and Client Secret before a Slack workspace is connected. {section.working ? "Next: an Owner or Admin of a Workspace chooses Add to Slack on its Connections page; that uses them for the first time." : "Once all three are saved, an Owner or Admin of a Workspace chooses Add to Slack on its Connections page."}</p>
    </div>
  );
}

/** The sender check of the mailbox: the name Receive a test email found, to confirm with a button, and what stands now. The button sends the name it shows only as a guard; the server stores the name from the test's own record. */
function MailServerName({ name }: { name: MailServerNameView }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const [say, setSay] = useState<{ text: string; ok: boolean } | null>(null);
  const standing = name.confirmed
    ? `Replies by mailbox are taken at once when ${name.confirmed} vouches for the sender${name.source === "server" ? " (set on the server)" : ""}.`
    : "No mail server name is confirmed, so a reply by mailbox waits for its sender to confirm it by email.";
  return (
    <div className="max-w-[62ch] space-y-2 text-sm" aria-live="polite">
      <p>{standing}</p>
      {name.found && name.found !== name.confirmed && name.source !== "server" && (
        <div className="space-y-2">
          <p>The last test email showed the mail server calling itself <strong>{name.found}</strong>. Confirm it only if that is the server of your mailbox.</p>
          <Button type="button" variant="outline" disabled={pending}
            onClick={() => start(async () => {
              const r = await confirmMailServerName(name.found!);
              setSay(r && "error" in r ? { text: r.error, ok: false } : { text: "Confirmed.", ok: true });
              router.refresh();
            })}>
            Confirm this name
          </Button>
        </div>
      )}
      {say && <p role={say.ok ? "status" : "alert"}>{say.text}</p>}
    </div>
  );
}

/** The form of a section: each setting with where its value comes from. A secret field starts empty; left empty, the
 * saved secret stays. Only changed fields are sent. */
function SectionForm({ section, canSeal }: { section: SectionView; canSeal: boolean }) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const router = useRouter();
  const changes = Object.fromEntries(Object.entries(draft).filter(([name, v]) => {
    const s = section.settings.find((x) => x.name === name)!;
    return v.trim() !== "" && (s.secret || v.trim() !== (s.value ?? ""));
  }));
  const save = (values: Record<string, string | null>, done: string) => start(async () => {
    if (await report(saveInstallationSettings(section.id, values), done)) { setDraft({}); router.refresh(); }
  });
  return (
    <div className="space-y-4">
      {!canSeal && section.settings.some((s) => s.secret) && (
        <p role="status" className="max-w-[62ch] text-sm">This server has no ZIFFR_SECRETS_KEY, so secret settings cannot be saved here. Docker makes one on first start; elsewhere, set it on the server.</p>
      )}
      <form
        className="space-y-4"
        onSubmit={(e) => { e.preventDefault(); if (Object.keys(changes).length) save(changes, "Saved. It works from now on, without a restart."); }}
      >
        {section.settings.map((s) => (
          <Field key={s.name} setting={s} value={draft[s.name] ?? (s.secret ? "" : s.value ?? "")} disabled={pending} onChange={(v) => setDraft((d) => ({ ...d, [s.name]: v }))}
            onRemove={() => { if (window.confirm(`Remove ${s.label} from this page?`)) save({ [s.name]: null }, `${s.label} removed.`); }} />
        ))}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending || !Object.keys(changes).length}>Save</Button>
          {section.id === "mail" && (
            <Button type="button" variant="outline" disabled={pending || !section.working || Object.keys(changes).length > 0}
              title={Object.keys(changes).length ? "Save first" : undefined}
              onClick={() => start(async () => { await report(sendTestEmail(), "Sent."); router.refresh(); })}>
              Send a test email
            </Button>
          )}
          {section.id === "telegram" && section.settings.some((x) => x.source !== "none") && (
            <Button type="button" variant="outline" disabled={pending || Object.keys(changes).length > 0}
              title={Object.keys(changes).length ? "Save first" : undefined}
              onClick={() => start(async () => { await report(checkTelegram(), "Telegram answers."); router.refresh(); })}>
              Check Telegram
            </Button>
          )}
        </div>
        {section.id === "telegram" && (
          <p className="max-w-xl text-sm text-muted-foreground">
            A picture for the bot: <a href="/brand/ziffr-telegram-bot.png" download className="underline underline-offset-2">download it</a>, then in @BotFather send /setuserpic, choose the bot and send the picture. Telegram has one bot and one picture for every Workspace.
          </p>
        )}
        {section.id === "telegram" && section.working && <TelegramTest disabled={pending || Object.keys(changes).length > 0} />}
      </form>
    </div>
  );
}

/** Lets Ziffr mail an address again (GLOSSARY: Mail Block). Ziffr keeps only a hash of a blocked address, so there is
 * no list to show: the Admin types the address somebody is waiting on. */
function LiftMailBlock() {
  const [address, setAddress] = useState("");
  const [pending, start] = useTransition();
  return (
    <form className="max-w-xl space-y-1" onSubmit={(e) => { e.preventDefault(); start(async () => { if (await report(liftMailBlock(address), "Done.")) setAddress(""); }); }}>
      <label htmlFor="lift-mail-block" className="block text-sm font-medium">Lift a Mail Block</label>
      <p className="text-xs text-muted-foreground">Ziffr stops mailing an address that bounced for good or reported a mail as spam. Once the address works again, or its holder wants mail again, enter it here. With Amazon SES, take it off the SES suppression list too.</p>
      <div className="flex gap-2">
        <Input id="lift-mail-block" type="email" required maxLength={320} autoComplete="off" spellCheck={false} value={address} onChange={(e) => setAddress(e.target.value)} disabled={pending} className="min-w-0 flex-1" />
        <Button type="submit" variant="outline" disabled={pending || !address.trim()}>Lift</Button>
      </div>
    </form>
  );
}

/** One setting: its label, where its value comes from, and a field unless the server sets it. */
function Field({ setting: s, value, disabled, onChange, onRemove }: { setting: SettingView; value: string; disabled: boolean; onChange: (v: string) => void; onRemove: () => void }) {
  const id = `setting-${s.name}`;
  const fixed = s.source === "server" || s.source === "cloud";
  const from = s.source === "cloud" ? "Set by Ziffr Cloud. It cannot be changed here."
    : s.source === "server" ? "Set on the server; it wins over this page. Change it there."
    : s.source === "page" ? (s.secret ? `Saved here${s.hint ? `, ends in …${s.hint}` : ""}. Type a new one to replace it.` : "Saved here.")
      : s.source === "default" ? "Not set: the Installation's default is used." : "Not set.";
  return (
    <div className="max-w-xl space-y-1">
      <label htmlFor={id} className="block text-sm font-medium">{s.label} <span className="break-all font-mono text-xs font-normal text-muted-foreground">{s.name}</span></label>
      <p className="text-xs text-muted-foreground">{s.help}</p>
      {fixed ? (
        <p id={id} className="rounded-[var(--radius-control)] border border-dashed border-border px-2 py-1.5 text-sm">{s.secret ? "Set on the server" : s.choices?.find((c) => c.value === s.value)?.label ?? s.value ?? (s.source === "cloud" ? "The usual value" : "")}{s.source === "cloud" && <span className="ml-2 text-xs text-muted-foreground">set by Ziffr Cloud</span>}</p>
      ) : (
        <div className="flex gap-2">
          {s.choices ? (
            <NativeSelect id={id} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} className="min-w-0 flex-1">
              <option value="">{s.source === "default" ? "The Installation's default" : "Choose"}</option>
              {s.choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </NativeSelect>
          ) : <Input id={id} type={s.secret ? "password" : "text"} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} maxLength={s.maxLength ?? 1000}
            autoComplete={s.secret ? "new-password" : "off"} spellCheck={false} placeholder={s.secret && s.source === "page" ? "Saved: leave empty to keep it" : s.placeholder} />}
          {s.source === "page" && <Button type="button" variant="outline" disabled={disabled} onClick={onRemove}>Remove</Button>}
        </div>
      )}
      <p className="text-xs text-muted-foreground">{from}{s.unreadable ? " The saved value no longer opens with this server's ZIFFR_SECRETS_KEY: save it again." : ""}</p>
    </div>
  );
}

/** What the page says about the latest Telegram test while it waits, and once it is done. */
function testWords(s: TelegramTestStatus): string {
  switch (s.state) {
    case "waiting_start": return "No Start yet: open the link and tap Start in Telegram.";
    case "sent": return "Sent, no answer yet: reply to the bot's message with a number. If your answer does not arrive, Telegram may not reach this Ziffr: try Check Telegram.";
    case "send_failed": return "Telegram got the Start, but Ziffr could not send the test message. Try Check Telegram, then test again.";
    case "expired": return "This test ran out after ten minutes. Start a new one.";
    default: return "";
  }
}

/** Test Telegram: a link that opens the bot with a one-time code, then where the test stands, asked every few
 * seconds while it waits. The test connects nobody to any Workspace. */
function TelegramTest({ disabled }: { disabled: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<TelegramTestStatus | null>(null);
  const [pending, start] = useTransition();
  const waiting = status?.state === "waiting_start" || status?.state === "sent";
  useEffect(() => {
    let on = true;
    telegramTestStatus().then((s) => { if (on && !("error" in s)) setStatus(s); });
    return () => { on = false; };
  }, []);
  useEffect(() => {
    if (!url || !waiting) return;
    const timer = setInterval(() => { telegramTestStatus().then((s) => { if (!("error" in s)) setStatus(s); }); }, 3000);
    return () => clearInterval(timer);
  }, [url, waiting]);
  return (
    <div className="max-w-xl space-y-2 rounded-[var(--radius-control)] border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" disabled={disabled || pending}
          onClick={() => start(async () => {
            const r = await startTelegramTest();
            if ("error" in r) { toast.error("Not done", { description: r.error }); return; }
            setUrl(r.url);
            setStatus({ state: "waiting_start", at: new Date().toISOString() });
          })}>
          Test Telegram
        </Button>
        {url && waiting && <a href={url} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "default" })}>Open the bot in Telegram</a>}
      </div>
      <p className="text-xs text-muted-foreground">Sends you a message from the bot and waits for your reply, so you know Ziffr reaches Telegram and Telegram reaches Ziffr. It connects you to no Workspace.</p>
      {status?.state === "done" && status.at && <p role="status" className="text-sm">Tested <RelativeTime at={status.at} />: message sent, answer received.</p>}
      {url && status && status.state !== "done" && status.state !== "none" && <p role="status" aria-live="polite" className="text-sm">{testWords(status)}</p>}
    </div>
  );
}

/** Replies by email beside its form: where the provider forwards to, the MX record the domain needs and what it has
 * now, a signing secret made here (shown this once, for the forwarder), and the test that waits for a real reply. */
function RepliesSetup({ replies, section, siteUrl, canSeal, mailboxSet }: { mailboxSet?: boolean; replies: RepliesView; section: SectionView; siteUrl: string | null; canSeal: boolean }) {
  const [secret, setSecret] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const secretSetting = section.settings.find((x) => x.name === "ZIFFR_INBOUND_SECRET");
  const domain = section.settings.find((x) => x.name === "ZIFFR_INBOUND_DOMAIN")?.value ?? replies.mx?.domain ?? null;
  return (
    <div className="max-w-[62ch] space-y-3 text-sm">
      <h3 className="font-medium">Setting it up</h3>
      <ol className="list-decimal space-y-2 pl-5">
        <li>
          Point the MX record of {domain ? <span className="font-mono text-xs">{domain}</span> : "the domain for replies"} at your inbound mail provider, such as Cloudflare Email Routing: <span className="font-mono text-xs">{domain ?? "in.example.com"} MX 10 &lt;the provider&apos;s inbound server&gt;</span>.
          {replies.mx && (replies.mx.records.length
            ? <span className="mt-1 block text-muted-foreground">Found now: <span className="font-mono text-xs">{replies.mx.records.join(", ")}</span></span>
            : <span className="mt-1 block text-muted-foreground">{replies.mx.problem}</span>)}
        </li>
        <li>
          Have the provider forward each message, unchanged and signed with the signing secret, to <span className="font-mono text-xs break-all">{siteUrl ? `${siteUrl.replace(/\/$/, "")}/api/inbound/email` : "<this Ziffr's address>/api/inbound/email"}</span>. The email guide has a forwarder for Cloudflare.
          {secretSetting && secretSetting.source !== "server" && (
            <span className="mt-2 block space-y-2">
              <Button type="button" variant="outline" disabled={pending || !canSeal}
                title={!canSeal ? "Needs ZIFFR_SECRETS_KEY on the server" : undefined}
                onClick={() => {
                  if (secretSetting.source === "page" && !window.confirm("Make a new signing secret? The forwarder must get it: the old one stops working at once.")) return;
                  start(async () => {
                    const r = await makeInboundSecret();
                    if ("error" in r) { toast.error("Not done", { description: r.error }); return; }
                    setSecret(r.secret);
                    router.refresh();
                  });
                }}>
                {secretSetting.source === "page" ? "Make a new signing secret" : "Make a signing secret"}
              </Button>
              {secret && (
                <span role="status" className="block space-y-1">
                  <span className="block">Copy it into the forwarder now; this page does not show it again.</span>
                  <span className="flex gap-2">
                    <Input readOnly value={secret} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} aria-label="The new signing secret" />
                    <Button type="button" variant="outline" onClick={() => { void navigator.clipboard?.writeText(secret).then(() => toast.success("Copied.")); }}>Copy</Button>
                  </span>
                </span>
              )}
            </span>
          )}
        </li>
        <li>Test it: Ziffr emails you, you reply, and the reply comes back through the provider.</li>
      </ol>
      {/* With a mailbox set up, Receive a test email in Mail is the test (spec 0083); this one is for the signed forward. */}
      {mailboxSet ? <p className="text-muted-foreground">A mailbox is set up for replies, so test it with Receive a test email under A mailbox. This test is for forwarding only.</p> : section.working ? <ReplyTest initial={replies.test} /> : <p className="text-muted-foreground">The test is offered once mail, the domain and the signing secret are set.</p>}
    </div>
  );
}

/** What the page says about a replies test. */
function replyTestWords(s: ReplyTestStatus): string | null {
  if (s.state === "waiting") return "Sent. Reply to the test email; this page shows the reply when it arrives. If nothing arrives, check the MX record and the forwarder's signing secret.";
  if (s.state === "expired") return "The last test ran out after thirty minutes without a reply. Start a new one.";
  if (s.state !== "received") return null;
  const from = s.fromAdmin ? "from your address" : "but not from the address it went to, so a real reply like it would be refused";
  const vouched = s.vouched ? "Your provider vouched for the sender." : s.vouchingAsked ? "Your provider did not vouch for the sender, so a real reply like it would wait for the person to confirm it by email: check Provider that vouches for senders against the name your provider writes." : "Nobody vouched for the sender: no provider is named to, so real replies wait for the person to confirm them by email.";
  return `Your reply arrived, signed, ${from}. ${vouched}`;
}

/** The replies test: a button that sends the email, then where it stands, asked every few seconds while it waits. */
function ReplyTest({ initial }: { initial: ReplyTestStatus }) {
  const [status, setStatus] = useState<ReplyTestStatus>(initial);
  const [pending, start] = useTransition();
  useEffect(() => {
    if (status.state !== "waiting") return;
    const timer = setInterval(() => { replyTestStatus().then((s) => { if (!("error" in s)) setStatus(s); }); }, 5000);
    return () => clearInterval(timer);
  }, [status.state]);
  const words = replyTestWords(status);
  return (
    <div className="space-y-2 rounded-[var(--radius-control)] border border-border p-3">
      <Button type="button" variant="outline" disabled={pending}
        onClick={() => start(async () => { if (await report(startReplyTest(), "Sent.")) setStatus({ state: "waiting", at: new Date().toISOString() }); })}>
        Test replies by email
      </Button>
      {words && <p role="status" aria-live="polite">{status.state === "received" && <>Tested <RelativeTime at={status.at} />: </>}{words}</p>}
    </div>
  );
}
