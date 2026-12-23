"use client";
// Check my setup on a Feed (spec 0130, decision 4; GLOSSARY: Feed Check, Feed, Feed Key): a full-screen sheet on a phone that tells an
// Owner or Admin in plain words whether the Feed is ready: its Metrics, its keys, its last call. A person may paste the whole Feed Key
// to learn whether it is one of this Feed's keys: it is checked in the browser for its shape, sent once, and the field is emptied
// as soon as the answer (or a refusal) is back. The key is never put in the address, the page text, a toast or the console.
import { useEffect, useRef, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { checkFeedSetupAction } from "@/app/feed-check-actions";
import { formatDate } from "@ziffr/core/format";
import type { FeedCheck } from "@ziffr/core/feed-check";

/** The shape of a Feed Key, as the server checks it first (kept here because a client component must not import the core's server code). */
const FEED_KEY_SHAPE_IN_BROWSER = /^zk_[0-9a-f]{12}_[A-Za-z0-9_-]{43}$/;

const LEVEL: Record<FeedCheck["notes"][number]["level"], { mark: string; word: string; cls: string }> = {
  ok: { mark: "✓", word: "Fine", cls: "text-good" },
  todo: { mark: "•", word: "To do", cls: "text-foreground" },
  wrong: { mark: "!", word: "Wrong", cls: "text-destructive" },
};

/** What the pasted key turned out to be, in words. */
function keyAnswerText(a: NonNullable<FeedCheck["pastedKey"]>): string {
  if (a.answer === "matches") return `This is the key “${a.name}”, valid until ${formatDate(a.expiresOn)}.`;
  if (a.answer === "revoked") return "This is a key of this Feed, but it was revoked. Make a new Feed Key.";
  if (a.answer === "ended") return "This is a key of this Feed, but it has ended. Make a new Feed Key.";
  return "This is not one of this Feed’s keys. It may belong to another Feed, or be mistyped.";
}

/** The button and the sheet of Check my setup for one Feed. */
export function FeedCheckPanel({ feedId, feedName }: { feedId: string; feedName: string }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [pasted, setPasted] = useState("");
  const [result, setResult] = useState<FeedCheck | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A leading "Bearer " is dropped: people copy the whole header value from n8n.
  const trimmed = pasted.trim().replace(/^Bearer\s+/i, "").trim();
  const shapeWrong = trimmed !== "" && !FEED_KEY_SHAPE_IN_BROWSER.test(trimmed);
  const run = (withKey: boolean) => {
    const key = withKey ? trimmed : undefined;
    start(async () => {
      try {
        const r = await checkFeedSetupAction(feedId, key);
        if (r && typeof r === "object" && "error" in r) { setError(String((r as { error: unknown }).error)); setResult(null); } else { setResult(r as FeedCheck); setError(null); }
      } catch {
        setError("The check did not work. Try again in a moment.");
      } finally {
        // Emptied whatever came back: the key is not kept in the page.
        setPasted("");
      }
    });
  };
  // The link in the steps after a template download (`?check=<Feed id>`) opens this Feed's check at once; only this Feed's own id matches.
  const wanted = useSearchParams()?.get("check") === feedId;
  const opened = useRef(false);
  useEffect(() => {
    if (wanted && !opened.current) { opened.current = true; setOpen(true); run(false); }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per page visit
  }, [wanted]);
  return (
    <>
      <Button type="button" variant="outline" size="sm" className="max-md:h-11" onClick={() => { setOpen(true); setResult(null); setError(null); run(false); }}>Check my setup</Button>
      <Sheet open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setPasted(""); setResult(null); setError(null); } }}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Check my setup: {feedName}</SheetTitle>
            <SheetDescription>What this Feed is ready for and what is still missing. Nothing is sent and no value is read.</SheetDescription>
          </SheetHeader>
          <div className="space-y-4 px-4 pb-6 text-sm">
            {pending && !result && <p className="text-muted-foreground" role="status">Checking…</p>}
            {error && <p className="text-destructive" role="alert">{error}</p>}
            {result && (
              <>
                <ul className="space-y-2" aria-label="What the check found">
                  {result.notes.map((n, i) => (
                    <li key={i} className="flex gap-2"><span className={`w-5 shrink-0 text-center font-medium ${LEVEL[n.level].cls}`} aria-label={LEVEL[n.level].word}>{LEVEL[n.level].mark}</span><span>{n.text}</span></li>
                  ))}
                </ul>
                {result.metrics.length > 0 && (
                  <section aria-label="Metrics">
                    <h3 className="mb-1 font-medium">Metrics</h3>
                    <ul className="divide-y divide-border rounded-[var(--radius-control)] border border-border">
                      {result.metrics.map((m) => (
                        <li key={m.id} className="space-y-0.5 px-3 py-2">
                          <span className="font-medium [overflow-wrap:anywhere]">{m.name}</span>{" "}
                          <span className="font-mono text-xs text-muted-foreground">{m.slug}{m.figure ? ` · ${m.figure}` : ""}</span>
                          <p className={m.state === "ready" ? "text-good" : "text-muted-foreground"}>{m.state === "ready" ? "Ready." : m.fix}</p>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {result.keys.length > 0 && (
                  <section aria-label="Keys">
                    <h3 className="mb-1 font-medium">Keys</h3>
                    <ul className="divide-y divide-border rounded-[var(--radius-control)] border border-border">
                      {result.keys.map((k) => (
                        <li key={k.prefix} className="flex flex-wrap gap-x-3 gap-y-0.5 px-3 py-2">
                          <span className="font-medium">{k.name}</span>
                          <span className="font-mono text-xs text-muted-foreground">zk_{k.prefix}_…</span>
                          <span className="text-muted-foreground">{k.state === "active" ? `until ${formatDate(k.expiresOn)}` : k.state}</span>
                          <span className="text-muted-foreground">{k.lastUsedAt ? `last used ${formatDate(k.lastUsedAt)}${k.lastStatus ? `, answer ${k.lastStatus}` : ""}` : "last used: never"}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {result.pastedKey && <p role="status" className="rounded-[var(--radius-control)] bg-muted p-3">{keyAnswerText(result.pastedKey)}</p>}
              </>
            )}
            <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (trimmed && !shapeWrong) run(true); }}>
              <Field>
                <FieldLabel htmlFor={`feed-check-key-${feedId}`}>Is a key right? Paste it here (optional)</FieldLabel>
                <Input id={`feed-check-key-${feedId}`} type="password" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="font-mono text-base" value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="zk_…" aria-invalid={shapeWrong} />
              </Field>
              {shapeWrong && <p className="text-destructive" role="alert">That does not look like a Feed Key. It starts with zk_ (a leading \u201cBearer \u201d is fine).</p>}
              <p className="text-xs text-muted-foreground">The key is compared once and then forgotten: it is not saved, logged or shown again.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" className="max-md:h-11" disabled={pending || !trimmed || shapeWrong}>Check this key</Button>
                <Button type="button" variant="outline" className="max-md:h-11" disabled={pending} onClick={() => run(false)}>Check again</Button>
              </div>
            </form>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
