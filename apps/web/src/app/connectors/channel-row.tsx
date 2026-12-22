// One app on its page under Connections → Channels (GLOSSARY: Connection): every channel is built the same way, so it is read at a
// glance: name, one status, one sentence, then what is set for the Workspace and what is the person's own. It only lays
// out what it is given; who sees which part is decided by the page and the core.
import { Mail, MessageCircle, MessageSquare, MessagesSquare, Send } from "lucide-react";
import type { ChannelTestRow } from "@ziffr/core/channel-test";
import { ChannelTest } from "./channel-test";

const CHANNEL = {
  email: { label: "Email", Icon: Mail },
  slack: { label: "Slack", Icon: MessageSquare },
  teams: { label: "Microsoft Teams", Icon: MessagesSquare },
  telegram: { label: "Telegram", Icon: Send },
  whatsapp: { label: "WhatsApp", Icon: MessageCircle },
};

/** Each app's name. */
export const APP_LABEL = Object.fromEntries(Object.entries(CHANNEL).map(([id, c]) => [id, c.label])) as Record<keyof typeof CHANNEL, string>;

/** The channels that have a row. */
export type ChannelId = keyof typeof CHANNEL;
/** What the page knows of a channel's row, whoever fills in its two parts. */
export type ChannelHead = {
  connected: boolean; sentence: string;
  /** The person's own latest Channel Test of this channel (null: none yet); left out where the person cannot send one (the demo, a Guest). */
  test?: { row: ChannelTestRow | null };
};

/** Tap targets of 44 px on a phone and under a finger. */
export const TAP = "max-md:min-h-11 pointer-coarse:min-h-11";
/** A rare or undoing action: lightly underlined words, an action but never the button the eye goes to. */
export const QUIET = `-mx-2.5 text-muted-foreground underline decoration-muted-foreground/50 underline-offset-4 ${TAP}`;

/** A part of a row under its own small heading; nothing when there is nothing to say. */
function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 max-w-prose break-words max-lg:border-t max-lg:border-border max-lg:pt-3 lg:border-l lg:border-border lg:pl-5">
      <h3 className="mb-1 text-xs font-medium text-muted-foreground">{title}</h3>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

/** The row: `children` are lines under the sentence, `workspace` the Workspace's setup, `you` the person's own link. */
export function ChannelRow({ id, connected, sentence, children, workspace, you, test }: ChannelHead & { id: ChannelId; children?: React.ReactNode; workspace?: React.ReactNode; you?: React.ReactNode }) {
  const { label, Icon } = CHANNEL[id];
  return (
    <section aria-labelledby={`${id}-h`} className="stock grid gap-x-5 gap-y-3 rounded-[var(--radius-card)] p-4 text-sm lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)]">
      <div className="min-w-0 max-w-prose">
        <h2 id={`${id}-h`} className="flex flex-wrap items-center gap-2 text-[length:var(--text-lg)]">
          <Icon aria-hidden className="size-4" /> {label}
          <span className={`rounded-full border px-2 text-xs font-medium ${connected ? "border-[var(--good)] text-[var(--good)]" : "border-border text-muted-foreground"}`}>{connected ? "Connected" : "Not set up"}</span>
        </h2>
        <p className="mt-1 text-muted-foreground">{sentence}</p>
        {children}
        {test && <ChannelTest channel={id} connected={connected} row={test.row} />}
      </div>
      {workspace ? <Part title="This Workspace">{workspace}</Part> : <div className="max-lg:hidden" />}
      {you ? <Part title="You">{you}</Part> : <div className="max-lg:hidden" />}
    </section>
  );
}
