"use client";
// The block a Contact's personal form page shows for a chat Connection (GLOSSARY: Contact, Connection): connected, why it
// cannot be started from here, the one-time link to open, or the button that makes it. Telegram and WhatsApp differ only
// in their words and in the action that makes the link; the confirmation by email is the same.
import { shown, unwrap } from "@/lib/action-error";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";

type Words = { name: string; linked: string; open: string; afterOpen: (minutes: number) => string; offer: string };

/** Connect `words.name` for the person whose form `code` is; `help` says why this form cannot start a connection. */
export function ChatConnect({ code, linked, help, words, start: makeLink }: { code: string; linked: boolean; help: string | null; words: Words; start: (code: string) => Promise<unknown> }) {
  const [pending, start] = useTransition();
  const [link, setLink] = useState<{ url: string; minutes: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = (f: () => Promise<void>) => start(async () => { try { setError(null); await f(); } catch (err) { setError(shown(err)); } });
  return (
    <div className="mt-4 rounded-2xl border bg-background p-4 text-sm">
      {linked ? (
        <p>{words.linked}</p>
      ) : help ? (
        <p>{help}</p>
      ) : link ? (
        <p className="flex flex-wrap items-center gap-2">
          <a href={link.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center max-sm:h-11 rounded-[var(--radius-control)] border border-input px-3 font-medium hover:bg-muted">{words.open}</a>
          <span className="text-muted-foreground">{words.afterOpen(link.minutes)}</span>
        </p>
      ) : (
        <p className="flex flex-wrap items-center justify-between gap-2">
          <span>{words.offer}</span>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => run(async () => setLink(unwrap(await makeLink(code)) as { url: string; minutes: number }))} className="max-sm:min-h-11">Connect {words.name}</Button>
        </p>
      )}
      {error && <p role="alert" className="mt-2 text-destructive">{error}</p>}
    </div>
  );
}
