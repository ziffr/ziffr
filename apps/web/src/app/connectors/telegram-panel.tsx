"use client";
// Telegram on the Connections page (spec 0016, tickets #24 and #25; GLOSSARY: Connection). Owners and Admins turn it on
// or off for the workspace; everyone sees which bot it is and that Telegram can read what goes through it, and
// connects their own Telegram with a one-time link. It gets the bot's username only, never its token.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { useConfirm } from "@/components/confirm-dialog";
import { setTelegram, telegramLinkStart, telegramRemindersAgain, telegramUnlink } from "@/app/connector-actions";
import type { TelegramConnectionView } from "@ziffr/core/telegram-connection";
import { ChannelRow, QUIET, TAP, type ChannelHead } from "./channel-row";
import { SetupGuide } from "./channels";

/** Turn Telegram on or off, and connect or disconnect your own Telegram. `workspaceName`: the one the link counts for; `linked`: whether the viewer is connected;
 * `stopped`: whether they stopped Prompts and reminders on Telegram with the button under one. */
export function TelegramPanel({ connection, linked, stopped, workspaceName, head }: { connection: TelegramConnectionView; linked: boolean; stopped: boolean; workspaceName: string; head: ChannelHead }) {
  const [link, setLink] = useState<{ url: string; minutes: number } | null>(null);
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const run = (f: () => Promise<unknown>, ok?: string) => start(async () => { try { unwrap(await f()); if (ok) toast.success(ok); } catch (err) { toast.error("Not done", { description: shown(err) }); } });
  const { bot, enabled, canManage } = connection;
  const workspace = !bot ? (
    <p>Telegram does not accept this Ziffr&rsquo;s bot token. Whoever runs this Ziffr can check it on its Installation settings page.</p>
  ) : enabled ? (
    <>
      <p>Messages come from <span className="font-medium">@{bot.username}</span>.</p>
      {canManage && <Button size="sm" variant="ghost" className={QUIET} disabled={pending} onClick={async () => { if (await confirm({ title: "Turn Telegram off?", description: "Nobody in this workspace gets messages there until it is turned on again. Who connected their Telegram stays connected.", confirmLabel: "Turn off" })) run(() => setTelegram(false), "Telegram is off"); }}>Turn off</Button>}
    </>
  ) : (
    <>
      <p>Off: Ziffr sends nothing by Telegram here.{canManage ? "" : " An Owner or Admin can turn it on."}</p>
      {canManage && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Button className={TAP} disabled={pending} onClick={() => run(() => setTelegram(true), "Telegram is on")}>Turn on</Button>
          <SetupGuide id="telegram" label="Telegram" />
        </div>
      )}
    </>
  );
  const you = (stopped || (bot && enabled)) && (
    <>
      {stopped && (
        <p role="status" className="flex flex-wrap items-center gap-2">
          You stopped requests for numbers and reminders on Telegram.
          <Button size="sm" variant="outline" className={TAP} disabled={pending} onClick={() => run(() => telegramRemindersAgain(), "You get them on Telegram again")}>Get them on Telegram again</Button>
        </p>
      )}
      {bot && enabled && (linked ? (
        <>
          <p>Your Telegram is linked, for {workspaceName} only.</p>
          <Button size="sm" variant="ghost" className={QUIET} disabled={pending} onClick={() => run(() => telegramUnlink(), "Telegram is disconnected")}>Disconnect</Button>
        </>
      ) : link ? (
        <p className="flex flex-wrap items-center gap-2">
          {/* A link the person opens themselves: a window opened after the round trip would be blocked. */}
          <a href={link.url} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", size: "sm", className: TAP })}>Open Telegram</a>
          <span className="text-muted-foreground">and tap Start within {link.minutes} minutes. Then reload this page.</span>
        </p>
      ) : (
        <>
          <p>Link your Telegram. The link counts for {workspaceName} only.</p>
          <Button size="sm" variant="outline" className={TAP} disabled={pending} onClick={() => run(async () => setLink(unwrap(await telegramLinkStart())))}>Connect Telegram</Button>
        </>
      ))}
    </>
  );
  return (
    <ChannelRow id="telegram" {...head} workspace={workspace} you={you || undefined}>
      {dialog}
      <p className="mt-1 text-xs text-muted-foreground">Telegram can read what its bots send and receive: numbers and questions pass through its servers.</p>
      {connection.polling && <p className="mt-1 text-xs text-muted-foreground">Answers are fetched by polling (<code>ZIFFR_TELEGRAM_POLLING</code>), as on a laptop: <code>pnpm telegram:poll</code> must be running.</p>}
    </ChannelRow>
  );
}
