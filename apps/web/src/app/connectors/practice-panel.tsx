"use client";
// "Send my messages here" under a channel on the Connections page of a Practice Workspace (spec 0063; GLOSSARY: Practice
// Workspace, Connection): its person switches email, Slack, Teams, Telegram and WhatsApp on for themself, each by itself. The core decides
// who may and sends only to the one place recorded.
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";
import { setPracticeWay } from "@/app/connector-actions";
import type { PracticeWayState } from "@ziffr/core/practice-ways";

const NAME = { email: "Email", slack: "Slack", teams: "Microsoft Teams", telegram: "Telegram", whatsapp: "WhatsApp" } as const;

/** What is so for one way, in a sentence: never by colour alone. */
function standing(s: PracticeWayState): string {
  if (!s.on) return s.cannot ?? "Off: your messages stay in the Outbox.";
  if (s.way === "email") return `On: your own messages go to ${s.address}.`;
  if (s.account === "recorded" && s.lastDigits) return `On: your own messages go to the WhatsApp number ending in ${s.lastDigits}. Not yours? Switch it off.`;
  if (s.account === "recorded") return `On: your own messages go to the ${NAME[s.way]} account you linked.`;
  if (s.account === "changed") return `On, but you linked another ${NAME[s.way]} account since, so nothing is sent. Switch it off and on to use the new one.`;
  if (s.way === "slack") return "On. Now link your own Slack account with a code (it uses the Slack you already connected in your own Workspace).";
  if (s.way === "teams" || s.way === "whatsapp") return `On. Now link your own ${NAME[s.way]} account with a code (it uses the connection of your own Workspace).`;
  return "On. Now turn Telegram on below, then connect your own Telegram.";
}

/** The switch of one way, shown under its channel's row, only for a channel that is set up: nothing else is sent anywhere. */
export function PracticeSwitch({ way: s }: { way: PracticeWayState }) {
  const [pending, start] = useTransition();
  const set = () => start(async () => {
    try {
      unwrap(await setPracticeWay(s.way, !s.on));
      toast.success(s.on ? `${NAME[s.way]} is off` : `${NAME[s.way]} is on`);
    } catch (err) {
      toast.error("Not done", { description: shown(err) });
    }
  });
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 pb-3 text-sm">
      <p className="min-w-0 flex-1 basis-60 text-muted-foreground [overflow-wrap:anywhere]">{standing(s)}</p>
      <Button type="button" role="switch" aria-checked={s.on} variant={s.on ? "default" : "outline"} className="min-h-11 sm:min-h-8" disabled={pending || (!s.on && s.cannot !== null)} onClick={set}>Send my messages here</Button>
    </div>
  );
}
