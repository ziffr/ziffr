"use client";
// The Channel Test on a channel's row (spec 0129; GLOSSARY: Channel Test, Test Message): one button that sends the person a short
// message through the channel and asks them to reply, then the state in words: not tested, waiting, works, reply not counted.
// Only the person's own state is shown; the page gives it from the core. While a test waits, the row asks again every few seconds and
// stops when the state changes, the tab is hidden or the test has run out.
import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { isActionError } from "@/lib/action-error";
import { channelTestStatus, startChannelTest } from "@/app/connector-actions";
import { CHANNEL_TEST_NOT_SET_UP, channelRowWords, type ChannelTestState } from "@ziffr/core/channel-test-words";
import type { ChannelTestRow } from "@ziffr/core/channel-test";

const EVERY_MS = 4000;
const GIVE_UP_MS = 24 * 3600_000;

/** A time in the browser's own language and zone: "today, 09:43" or the date. */
function when(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? `today, ${time}` : `${d.toLocaleDateString()} ${time}`;
}

/** The test block: state pill, one line, one button. `connected` false shows it off with the reason. */
export function ChannelTest({ channel, connected, row }: { channel: ChannelTestRow["channel"]; connected: boolean; row: ChannelTestRow | null }) {
  const router = useRouter();
  const [now, setNow] = useState<ChannelTestRow | null>(row);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const state: ChannelTestState = now?.state ?? "none";
  const words = channelRowWords(state, { channel, address: now?.address ?? null, when: when(now?.repliedAt ?? now?.sentAt ?? null) });
  const sentAt = now?.sentAt ? Date.parse(now.sentAt) : 0;
  const waits = state === "waiting" || state === "wrong_sender" || state === "unverified";

  const look = useCallback(async () => {
    const r = await channelTestStatus();
    if (isActionError(r)) return;
    setNow(r.find((x) => x.channel === channel) ?? null);
  }, [channel]);

  useEffect(() => {
    if (!waits || Date.now() - sentAt > GIVE_UP_MS) return;
    const timer = setInterval(() => { if (document.visibilityState === "visible") void look(); }, EVERY_MS);
    return () => clearInterval(timer);
  }, [waits, sentAt, look]);

  const press = () => start(async () => {
    setNote(null);
    const r = await startChannelTest(channel);
    if (isActionError(r)) { setNote(r.error); return; }
    if (r.state === "kept" || r.state === "limited") { setNote(r.note); return; }
    toast.success("Test message sent");
    await look();
    router.refresh();
  });

  return (
    <div className="mt-3 space-y-2 border-t border-border pt-3" data-channel-test={channel} data-state={state}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`inline-flex items-center gap-1 rounded-full border px-2 text-xs font-medium ${state === "works" ? "border-[var(--good)] text-[var(--good)]" : "border-border text-muted-foreground"}`}>
          {state === "works" && <CheckCircle2 aria-hidden className="size-3" />}
          {connected ? words.pill : "Not set up"}
        </span>
      </div>
      <p className="text-muted-foreground" role="status" aria-live="polite" suppressHydrationWarning>{connected ? words.line : CHANNEL_TEST_NOT_SET_UP}</p>
      {note && <p role="alert" className="text-destructive">{note}</p>}
      <Button type="button" size="sm" variant={state === "none" ? "default" : "outline"} className="max-md:min-h-11 max-md:w-full pointer-coarse:min-h-11" disabled={!connected || pending} onClick={press}>
        {pending ? "Sending…" : words.button}
      </Button>
    </div>
  );
}
