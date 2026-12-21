"use client";
// The Setup Guide's "Connect a chat app" step (GLOSSARY: Setup Guide): where to link Slack, Teams, WhatsApp or Telegram, for
// anyone. The step ticks by itself once a chat app is linked; Skip puts it aside. Links only: nothing is read or sent here.
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { isActionError, UNEXPECTED } from "@/lib/action-error";
import { skipStep } from "./actions";
import { PHONE_ACTIONS, PHONE_BUTTON, PHONE_FOOTER, PHONE_LINK_BUTTON } from "./phone";

/** The step: `manager` is true for an Owner or Admin, who can also set the chat apps up for everyone. */
export function ChatStep({ manager }: { manager: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const skip = () => start(async () => {
    setError(null);
    try {
      const r = await skipStep("chat");
      if (isActionError(r)) { setError(r.error); return; }
      router.push("/");
    } catch { setError(UNEXPECTED); }
  });
  return (
    <div className="space-y-6">
      <p className="text-sm">Pick the chat app you use at work. Ziffr then asks you for numbers there and takes your answers back the same way. Email always works too.</p>
      <div className={PHONE_ACTIONS}>
        <Link href="/settings/deliveries" className={PHONE_LINK_BUTTON}>Link my chat app</Link>
        {manager && <Link href="/connectors" className={PHONE_LINK_BUTTON}>Set up chat apps for the team</Link>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className={PHONE_FOOTER}>
        <Button type="button" variant="outline" className={PHONE_BUTTON} disabled={pending} onClick={skip}>Skip for now</Button>
        <Link href="/" className={`${PHONE_LINK_BUTTON} sm:h-9`}>Go to Ziffr</Link>
      </div>
    </div>
  );
}
