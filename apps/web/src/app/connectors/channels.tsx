// The apps of Connections → Channels that need no panel of their own (GLOSSARY: Connection): email, and a chat app that
// cannot be set up from this page. Whether a way is real comes from the core's whatWorksHere (spec 0021), so the page
// says what the queue does. Installation Admins get a link to where a missing one is set up (#532).
import Link from "next/link";
import { Mail, MessageCircle, MessageSquare, MessagesSquare, Send, Ticket } from "lucide-react";
import type { ConnectorId } from "@ziffr/core/connectors/index";
import type { WayState } from "@ziffr/core/what-works-here";
import { ChannelRow, TAP, type ChannelHead, type ChannelId } from "./channel-row";
import { OptedOutNote } from "./opted-out";

/** Each Connection's icon, also for the Outbox. */
export const ICON: Record<ConnectorId, typeof Mail> = { slack: MessageSquare, email: Mail, teams: MessagesSquare, telegram: Send, whatsapp: MessageCircle, tickets: Ticket };

/** The setup page of each chat app on the docs site: fixed public addresses, the same for everyone who sees it. */
const SETUP_GUIDE: Partial<Record<ChannelId, string>> = {
  slack: "https://docs.ziffr.net/connect/slack/",
  teams: "https://docs.ziffr.net/connect/teams/",
  telegram: "https://docs.ziffr.net/connect/telegram/",
  whatsapp: "https://docs.ziffr.net/connect/whatsapp/",
};

const LINK = `inline-flex min-h-8 items-center underline ${TAP}`;

/** In the demo, the way to play the sender of a value. */
function TryLink({ label }: { label: string }) {
  return <Link href="/connectors/coming-in/replies" aria-label={`Try sending a value by ${label}`} className={LINK}>Try sending a value</Link>;
}

/** The setup guide of a chat app. */
export function SetupGuide({ id, label }: { id: ChannelId; label: string }) {
  return <a href={SETUP_GUIDE[id]} target="_blank" rel="noreferrer" aria-label={`How to set up ${label}`} className={LINK}>How to set up</a>;
}

/** The way to Installation settings, given to Installation Admins only. */
function InstallationLink({ href }: { href: string }) {
  return <Link href={href} className={LINK}>Set it up on Installation settings</Link>;
}

/** Email: nothing to connect per Workspace. `way` is its state; `optedOut`, whether the viewer stopped these. */
export function EmailRow({ way, replies, optedOut, demo, installationHref, test }: { way: WayState | undefined; replies: boolean; optedOut: boolean; demo: boolean; installationHref: string | null; test?: ChannelHead["test"] }) {
  const connected = way?.state === "real";
  return (
    <ChannelRow
      id="email"
      connected={connected}
      test={test}
      sentence={replies || demo ? "Reply to an email with a number to record it." : "Each request has a link to answer in Ziffr."}
      workspace={demo ? undefined : connected ? <p>Nothing to set up.</p> : (
        <>
          <p>{way?.reason}</p>
          {installationHref && <InstallationLink href={installationHref} />}
        </>
      )}
      you={optedOut ? <OptedOutNote bare says="You stopped requests for numbers and reminders by email." /> : connected ? <p>Messages go to the address you sign in with.</p> : undefined}
    >
      {demo && <TryLink label="Email" />}
    </ChannelRow>
  );
}

/** Said here instead of the core's reason for WhatsApp, which sends the reader to this very page: this row shows only
 * where the server cannot connect it, so nobody in the Workspace has anything to press yet. */
const WHATSAPP_NOT_HERE = "This Ziffr cannot connect WhatsApp yet, so WhatsApp messages stay in the Outbox. Whoever runs this Ziffr has to switch it on; then an Owner or Admin can connect it here.";

/** A chat app this page cannot connect: why not, and where to read how. */
export function UnofferedRow({ id, label, sentence, way, demo, canTry, installationHref, test }: { id: ChannelId; label: string; sentence: string; way: WayState | undefined; demo: boolean; canTry: boolean; installationHref: string | null; test?: ChannelHead["test"] }) {
  return (
    <ChannelRow
      id={id}
      connected={way?.state === "real"}
      test={test}
      sentence={sentence}
      workspace={
        <>
          {!demo && way && <p>{id === "whatsapp" && way.state === "simulated" ? WHATSAPP_NOT_HERE : way.reason}</p>}
          <div className="flex flex-wrap gap-x-4">
            <SetupGuide id={id} label={label} />
            {installationHref && way?.state === "simulated" && <InstallationLink href={installationHref} />}
          </div>
        </>
      }
    >
      {demo && canTry && <TryLink label={label} />}
    </ChannelRow>
  );
}
