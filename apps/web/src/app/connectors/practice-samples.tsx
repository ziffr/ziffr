"use client";
// The three sample buttons on the Connections page of a Practice Workspace (spec 0063; GLOSSARY: Practice Workspace,
// Prompt, Round-up, Alert): each sends the person one real message on the chat app you switched on. The core decides who may.
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";
import { sendPracticeSample } from "@/app/connector-actions";

const SAMPLES = [["prompt", "Send me a sample Prompt"], ["roundup", "Send me a Round-up"], ["alert", "Send me an Alert"]] as const;

/** The buttons, with the outcome said as a toast. */
export function PracticeSamples() {
  const [pending, start] = useTransition();
  const send = (kind: string) => start(async () => {
    try {
      const done = unwrap(await sendPracticeSample(kind));
      const app = { slack: "Slack", teams: "Microsoft Teams", telegram: "Telegram", whatsapp: "WhatsApp" }[done.way];
      if (done.state === "sent") toast.success(kind === "prompt" ? `Sent on ${app}. Reply to the message with a number.` : `Sent on ${app}.`);
      else if (done.state === "queued") toast.success(`On its way to ${app}.`);
      else toast.error(done.note ?? "It was not sent.");
    } catch (err) {
      toast.error(shown(err));
    }
  });
  return (
    <div className="flex flex-wrap gap-2">
      {SAMPLES.map(([kind, label]) => <Button key={kind} variant="outline" size="sm" className="min-h-11 sm:min-h-8" disabled={pending} onClick={() => send(kind)}>{label}</Button>)}
    </div>
  );
}
