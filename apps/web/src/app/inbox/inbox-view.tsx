"use client";
// The Inbox of a Practice Workspace (spec 0129; GLOSSARY: Inbox): Email and Chat tabs, a list and a reader with Reply, or the chat with
// a field to write to Ziffr. Everything stays in Ziffr, and the page says so. The server actions call only the core.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import type { InboxItem, InboxView as View } from "@ziffr/core/practice-inbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { shown, unwrap } from "@/lib/action-error";
import { markInboxRead, replyInInbox, sendInboxChat } from "./actions";

const TAB = "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm";
const NOTE = "rounded-md bg-muted px-3 py-2 text-sm text-foreground";
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** The Inbox with its two tabs; `channel` is the open one. */
// A message of a Workspace carries a placeholder where a real send puts a link to the one page for the numbers; the Inbox has no such page, so its line is left out.
const noPlaceholder = (body: string) => body.split("\n").filter((l) => !l.includes("[the one page for your numbers]")).join("\n").trimEnd();

export function InboxView({ channel, view }: { channel: "email" | "chat"; view: View }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [text, setText] = useState("");
  const incoming = view.items.filter((i) => i.direction === "in");
  const newestFirst = [...incoming].reverse();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const current = newestFirst.find((i) => i.threadKey === openKey) ?? newestFirst[0];
  const answers = current ? view.items.filter((i) => i.direction === "out" && i.threadKey === current.threadKey) : [];
  const run = (job: () => Promise<unknown>, after?: () => void) => start(async () => {
    try { await job(); after?.(); router.refresh(); } catch (err) { toast.error(shown(err)); }
  });
  const open = (item: InboxItem) => { setOpenKey(item.threadKey); if (!item.read) run(async () => unwrap(await markInboxRead(item.threadKey))); };
  return (
    <div className="space-y-4">
      <nav aria-label="Inbox" className="flex flex-wrap gap-2">
        <Link href="/inbox" aria-current={channel === "email" ? "page" : undefined} className={`${TAB} ${channel === "email" ? "bg-foreground text-background" : ""}`}>Email <span className="text-xs">{view.unread.email}</span></Link>
        <Link href="/inbox?tab=chat" aria-current={channel === "chat" ? "page" : undefined} className={`${TAB} ${channel === "chat" ? "bg-foreground text-background" : ""}`}>Chat <span className="text-xs">{view.unread.chat}</span></Link>
      </nav>
      {channel === "email" ? (
        <div className="grid gap-4 md:grid-cols-[340px_1fr]">
          <ul className="space-y-1">
            {newestFirst.length === 0 && <li className="text-sm text-muted-foreground">Nothing yet. Use the buttons below to see a message arrive.</li>}
            {newestFirst.map((i) => (
              <li key={i.id}>
                <Button type="button" variant="outline" onClick={() => open(i)} className="flex h-auto min-h-11 w-full min-w-0 flex-col items-start overflow-hidden px-3 py-2 text-left text-sm font-normal">
                  <span className={`block w-full min-w-0 truncate ${i.read ? "" : "font-semibold"}`}>{i.read ? "" : "• "}{i.subject}</span>
                  <span className="text-xs text-muted-foreground">Ziffr · {when(i.at)}</span>
                </Button>
              </li>
            ))}
          </ul>
          {current && (
            <article className="space-y-3 rounded-md border p-4">
              <p className={NOTE}>Nordwind Workspace: this message stays inside Ziffr. Nothing was sent to a real address.</p>
              <p className="text-xs text-muted-foreground">From: Ziffr · To: you · {when(current.at)}</p>
              <h2 className="text-base font-semibold">{current.subject}</h2>
              <p className="whitespace-pre-wrap break-words text-sm">{noPlaceholder(current.body)}</p>
              {answers.map((a) => <p key={a.id} className="whitespace-pre-wrap rounded-md bg-muted px-3 py-2 text-sm">{a.body}</p>)}
              {current.canReply && current.deliveryId !== null && (
                <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); const id = current.deliveryId!; run(async () => unwrap(await replyInInbox(id, text)), () => setText("")); }}>
                  <Input aria-label="Reply" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} className="min-h-11 min-w-0 flex-1 text-base" />
                  <Button type="submit" disabled={pending || !text.trim()} className="min-h-11">Reply</Button>
                </form>
              )}
            </article>
          )}
        </div>
      ) : (
        <div className="space-y-3 rounded-md border p-4">
          <p className={NOTE}>Nordwind Workspace: this chat stays inside Ziffr.</p>
          <ul className="space-y-2">
            {view.items.map((i) => <li key={i.id} className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm ${i.direction === "out" ? "ml-auto bg-foreground text-background" : "bg-muted"}`}>{i.body}</li>)}
          </ul>
          <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); run(async () => unwrap(await sendInboxChat(text)), () => setText("")); }}>
            <Input aria-label="Write to Ziffr" placeholder="Write to Ziffr" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} className="min-h-11 min-w-0 flex-1 text-base" />
            <Button type="submit" disabled={pending || !text.trim()} className="min-h-11">Send</Button>
          </form>
        </div>
      )}
    </div>
  );
}
