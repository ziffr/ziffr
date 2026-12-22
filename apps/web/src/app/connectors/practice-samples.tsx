"use client";
// The three sample buttons on the Connections page of a Practice Workspace (spec 0063; GLOSSARY: Practice Workspace,
// Prompt, Round-up, Alert): each sends the person one real message on the chat app you switched on. The core decides who may.
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { shown, unwrap } from "@/lib/action-error";
import { sendPracticeSample, showPracticeMe, showPracticeMeInOwn } from "@/app/connector-actions";

const SAMPLES = [["prompt", "Send me a sample Prompt"], ["roundup", "Send me a Round-up"], ["alert", "Send me an Alert"]] as const;

const SHOWS = [["task", "Give me a Task"], ["question", "Ask me a Question"], ["approval", "Send me a value to approve"], ["submitted", "Tell me someone submitted"], ["alert", "Fire an Alert"]] as const;

/** The buttons, with the outcome said as a toast. */
export function PracticeSamples({ ownWorkspaceId }: { ownWorkspaceId?: string } = {}) {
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
  // A made-up person does it to you ("Show me"); it arrives on the way you switched on.
  const show = (kind: string) => start(async () => {
    try {
      const done = unwrap(ownWorkspaceId ? await showPracticeMeInOwn(ownWorkspaceId, kind) : await showPracticeMe(kind));
      const app = done.way === "slack" ? "Slack" : "Telegram";
      if (done.state === "sent" || done.state === "queued") toast.success(`${done.by ? `${done.by}: ` : ""}${done.what} Look in ${app}.`);
      else toast.error(done.note ?? "It was not sent.");
    } catch (err) {
      toast.error(shown(err));
    }
  });
  return (
    <div className="space-y-3">
      {!ownWorkspaceId && <div className="flex flex-wrap gap-2">
        {SAMPLES.map(([kind, label]) => <Button key={kind} variant="outline" size="sm" className="min-h-11 sm:min-h-8" disabled={pending} onClick={() => send(kind)}>{label}</Button>)}
      </div>}
      <div>
        <p className="mb-2 text-sm text-muted-foreground">Show me: a made-up person does it, and you see it arrive. Ask a made-up person something yourself and they answer after a moment.</p>
        <div className="flex flex-wrap gap-2">
          {SHOWS.map(([kind, label]) => <Button key={kind} variant="outline" size="sm" className="min-h-11 sm:min-h-8" disabled={pending} onClick={() => show(kind)}>{label}</Button>)}
        </div>
      </div>
    </div>
  );
}
