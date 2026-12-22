"use client";
// The Slack connection on the Connections page (spec 0007; GLOSSARY: Connection). Owners and Admins connect or
// disconnect the workspace's Slack; everyone sees how Slack knows them, and can link their Slack account with a code.
// It gets the Slack workspace's name only, never its token.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/confirm-dialog";
import { AnsweredForm } from "@/components/answered-form";
import { switchWorkspace } from "@/app/auth-actions";
import { connectSlack, disconnectSlack, slackLinkCode, setSlackHere, slackRemindersAgain, unlinkSlack } from "@/app/connector-actions";
import type { SlackConnectionView } from "@ziffr/core/slack-connection";
import { ChannelRow, QUIET, TAP, type ChannelHead } from "./channel-row";
import { SetupGuide } from "./channels";

/** Slack's own four-colour mark, as Slack's brand guidelines show it beside "Add to Slack"; decorative, the button's text says it. */
function SlackMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 123 123" className="size-4 shrink-0">
      <path fill="#E01E5A" d="M25.8 77.6c0 7.1-5.8 12.9-12.9 12.9S0 84.7 0 77.6s5.8-12.9 12.9-12.9h12.9v12.9zm6.5 0c0-7.1 5.8-12.9 12.9-12.9s12.9 5.8 12.9 12.9v32.3c0 7.1-5.8 12.9-12.9 12.9s-12.9-5.8-12.9-12.9V77.6z" />
      <path fill="#36C5F0" d="M45.2 25.8c-7.1 0-12.9-5.8-12.9-12.9S38.1 0 45.2 0s12.9 5.8 12.9 12.9v12.9H45.2zm0 6.5c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9H12.9C5.8 58.1 0 52.3 0 45.2s5.8-12.9 12.9-12.9h32.3z" />
      <path fill="#2EB67D" d="M97 45.2c0-7.1 5.8-12.9 12.9-12.9s12.9 5.8 12.9 12.9-5.8 12.9-12.9 12.9H97V45.2zm-6.5 0c0 7.1-5.8 12.9-12.9 12.9s-12.9-5.8-12.9-12.9V12.9C64.7 5.8 70.5 0 77.6 0s12.9 5.8 12.9 12.9v32.3z" />
      <path fill="#ECB22E" d="M77.6 97c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9-12.9-5.8-12.9-12.9V97h12.9zm0-6.5c-7.1 0-12.9-5.8-12.9-12.9s5.8-12.9 12.9-12.9h32.3c7.1 0 12.9 5.8 12.9 12.9s-5.8 12.9-12.9 12.9H77.6z" />
    </svg>
  );
}

/** Connect, disconnect and link Slack. `link` is how the viewer is known there; `stopped`, whether they stopped
 * Prompts and reminders on Slack; `notice`, what "Add to Slack" did; `holder`, the person's own Workspace that already has that Slack workspace. */
export function SlackPanel({ connection, link, stopped, notice, holder, organisation, head }: { connection: SlackConnectionView; link: "code" | "email" | null; stopped: boolean; notice?: string; holder?: { id: string; name: string }; organisation?: { name: string }; head: ChannelHead }) {
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const [code, setCode] = useState<{ code: string; minutes: number } | null>(null);
  const run = (f: () => Promise<unknown>, ok?: string) => start(async () => { try { unwrap(await f()); if (ok) toast.success(ok); } catch (err) { toast.error("Not done", { description: shown(err) }); } });
  const team = connection.team;
  const org = connection.organisation;
  // Where the Organisation is hosted, only its Admin connects or disconnects; each Workspace's Owner or Admin switches it on for itself.
  const mayConnect = org ? org.canConnect : connection.canManage;
  const usable = !org || org.usedHere;
  const workspace = team ? (
    <>
      <p>Slack workspace <span className="font-medium">{team.name || "of your team"}</span>{org ? <>, connected by your organisation <span className="font-medium">{org.name}</span></> : null}.</p>
      {org && <p>{org.using} of {org.of} {org.of === 1 ? "workspace uses" : "workspaces use"} it{org.usingNames?.length ? `: ${org.usingNames.join(", ")}` : ""}.</p>}
      {org && (
        org.canSwitch ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" role="switch" aria-checked={org.usedHere} size="sm" variant={org.usedHere ? "default" : "outline"} className={TAP} disabled={pending} onClick={() => run(async () => unwrap(await setSlackHere(!org.usedHere)), org.usedHere ? "Slack is off in this Workspace" : "Slack is on in this Workspace")}>
              {org.usedHere ? "Slack is on in this Workspace" : "Use Slack in this Workspace"}
            </Button>
          </div>
        ) : (
          <p>{org.usedHere ? "Slack is on in this Workspace." : "Slack is off in this Workspace until an Owner or Admin of it switches it on."}</p>
        )
      )}
      {team.customizes === false && (
        <p role="status">
          Messages carry the Ziffr app&apos;s name and icon, not this Workspace&apos;s, because Slack&apos;s permission to change them is missing.{mayConnect ? " Reconnect to grant it. If that does not help, whoever runs this Ziffr adds the chat:write.customize scope to the Slack app (see the Slack guide)." : " Whoever connected it can reconnect it to grant that."}
        </p>
      )}
      {team.slashCommand === false && (
        <p role="status">
          To say which Workspace your numbers go to with /workspace in Slack, Slack must be added again once, so that it can add the command.{mayConnect ? " Reconnect to do that." : org ? " An Organisation Admin can reconnect Slack to do that." : " An Owner or Admin can reconnect Slack to do that."}
        </p>
      )}
      {mayConnect && (
        <div className="flex flex-wrap items-center gap-3">
          {(team.customizes === false || team.slashCommand === false) && <AnsweredForm action={connectSlack}><Button type="submit" size="sm" variant="outline" className={TAP} disabled={pending}>Reconnect Slack</Button></AnsweredForm>}
          <Button size="sm" variant="ghost" className={QUIET} disabled={pending} onClick={async () => { if (await confirm({ title: "Disconnect Slack?", description: org ? "Slack ends in every Workspace of your organisation: nobody gets messages there any more until it is connected again. Who was found on Slack is forgotten." : "Nobody gets messages there any more until it is connected again. Who was found on Slack is forgotten.", confirmLabel: "Disconnect Slack" })) run(() => disconnectSlack(), "Slack is disconnected"); }}>Disconnect Slack</Button>
        </div>
      )}
    </>
  ) : (
    <>
      <p>Until it is connected, messages by Slack stay in the Outbox.{mayConnect ? "" : org ? " An Organisation Admin can connect it for all Workspaces of your organisation." : " An Owner or Admin can connect it."}</p>
      {mayConnect && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <AnsweredForm action={connectSlack}><Button type="submit" className={`${TAP} gap-2`} disabled={pending}><SlackMark />Add to Slack</Button></AnsweredForm>
          <SetupGuide id="slack" label="Slack" />
        </div>
      )}
    </>
  );
  const you = ((team && usable) || stopped) && (
    <>
      {stopped && (
        <p role="status" className="flex flex-wrap items-center gap-2">
          You stopped requests for numbers and reminders on Slack.
          <Button size="sm" variant="outline" className={TAP} disabled={pending} onClick={() => run(() => slackRemindersAgain(), "You get them on Slack again")}>Get them on Slack again</Button>
        </p>
      )}
      {team && usable && <p>{link === "code" ? "Your Slack account is linked." : link === "email" ? "Slack found you by your email address." : "Slack looks for you by your email address. Another address there? Link your account."}</p>}
      {team && usable && (code ? (
        <p>Send the Ziffr app on Slack this message within {code.minutes} minutes: <code className="rounded bg-[var(--muted)] px-1.5 py-0.5 select-all">link {code.code}</code></p>
      ) : (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <Button size="sm" variant={link ? "ghost" : "outline"} className={link ? QUIET : TAP} disabled={pending} onClick={() => run(async () => setCode(unwrap(await slackLinkCode())))}>{link ? "Link another account" : "Link my Slack account"}</Button>
          {link && <Button size="sm" variant="ghost" className={QUIET} disabled={pending} onClick={async () => { if (await confirm({ title: "Disconnect my Slack account?", description: "Ziffr stops reaching you on Slack, and what you sent from it is no longer answered. Only your own account is disconnected. Ziffr will not look for you on Slack by your email address again until you link an account yourself here.", confirmLabel: "Disconnect my Slack account" })) run(() => unlinkSlack(), "Your Slack account is disconnected"); }}>Disconnect my Slack account</Button>}
        </div>
      ))}
    </>
  );
  return (
    <ChannelRow id="slack" {...head} workspace={workspace} you={you || undefined}>
      {dialog}
      {holder ? (
        <p role="status" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-medium">
          That Slack workspace is already connected to {holder.name}, another of your Ziffr workspaces. You can switch Workspace at the top of the menu.
          <Button size="sm" variant="outline" className={TAP} disabled={pending} onClick={() => run(() => switchWorkspace(holder.id))}>Switch to {holder.name}</Button>
        </p>
      ) : organisation ? (
        <p role="status" className="mt-2 font-medium">That Slack workspace is already connected to {organisation.name}. An Organisation Admin there can disconnect it, then it can be connected here.</p>
      ) : notice && <p role="status" className="mt-2 font-medium">{notice}</p>}
    </ChannelRow>
  );
}
