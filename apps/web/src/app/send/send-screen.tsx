"use client";
// The working part of "Send a value" (spec 0077 part 2; GLOSSARY: Quick add, Undo, Kept Message, Remembered Choice):
// the field, what came of the message with its choices, an offered new Metric and Undo, the kept messages and the
// remembered choices. The core
// decides everything; this screen passes the words and the pressed choice on, and holds each button while one request
// runs, so that two presses never send a value twice.
import { useRef, useState, useTransition } from "react";
import type { QuickAnswer, QuickChoice, QuickMetric } from "@ziffr/core/quick-add-home";
import type { RememberedChoice } from "@ziffr/core/remembered-choices";
import { UndoValue } from "@/app/metrics/[slug]/undo-value-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { UNEXPECTED, isActionError, type ActionError } from "@/lib/action-error";
import { createOffered, discardKept, finishKept, forgetChoice, sendQuickValue, type Sent } from "./actions";

/** One Kept Message as the page shows it. `partly`: some of its values were sent since it was kept. */
export type KeptLine = { id: string; message: string; from: string; until: string; partly: boolean };

/** The message the answers on screen are about. */
type Shown = Sent & { message: string };

/** A button that is a finger's width on a phone and wraps long words. */
const BUTTON = "h-auto min-h-9 whitespace-normal py-1.5 text-left break-words max-md:min-h-11";
const CARD = "rounded-[var(--radius-card)] stock px-4 py-3";

/** The field, the answers, the kept messages and the remembered choices. With `on` false nothing can be sent. */
export function SendScreen({ on, metrics, kept, choices }: { on: boolean; metrics: QuickMetric[]; kept: KeptLine[]; choices: RememberedChoice[] }) {
  const [text, setText] = useState("");
  const [shown, setShown] = useState<Shown | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const field = useRef<HTMLInputElement>(null);
  const result = useRef<HTMLDivElement>(null);

  /** One request at a time; a refusal or a failure is said above the answers. */
  const run = <T,>(request: () => Promise<T | ActionError>, then: (answer: T) => void) => {
    setError(null);
    start(async () => {
      try {
        const r = await request();
        if (isActionError(r)) setError(r.error);
        else then(r);
      } catch {
        setError(UNEXPECTED);
      }
    });
  };

  const send = (message: string) =>
    run(() => sendQuickValue(message), (r) => {
      setShown({ ...r, message });
      // Kept in the field only where nothing of it went anywhere, so that it can be put right.
      if (r.keptId || r.answers.some((a) => a.tone === "done")) setText("");
    });

  /** After a choice or a yes only that value's answer comes back; the others stand. It takes the place of the question. */
  const replace = (current: Shown, part: number | undefined, r: Sent) => {
    const next = r.answers.find((n) => n.part === part) ?? r.answers[0];
    setShown({ message: current.message, keptId: r.keptId, answers: current.answers.map((a) => (a.part === part && next ? { ...next, part: a.part } : a)) });
  };

  const choose = (current: Shown, choice: QuickChoice) =>
    run(() => (current.keptId ? finishKept(current.keptId, choice.pick) : sendQuickValue(current.message, choice.pick)), (r) => replace(current, choice.pick.part, r));

  const create = (current: Shown, keptId: string, a: QuickAnswer) =>
    run(() => createOffered(keptId, { part: a.part, words: a.offer }), (r) => replace(current, a.part, r));

  const finish = (line: KeptLine) =>
    run(() => finishKept(line.id), (r) => {
      setShown({ ...r, message: line.message });
      result.current?.scrollIntoView({ block: "nearest" });
    });

  const discard = (id: string) =>
    run(() => discardKept(id), () => setShown((s) => (s?.keptId === id ? null : s)));

  const undone = (part: number, words: string) =>
    setShown((s) => s && { ...s, answers: s.answers.map((a) => (a.part === part ? { ...a, text: words, undo: null } : a)) });

  return (
    <div className="flex max-w-2xl flex-col gap-8">
      {on ? (
        <section className="flex flex-col gap-3">
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!pending && text.trim()) send(text);
            }}
          >
            <label className="flex min-w-0 flex-1 basis-56 flex-col gap-1 text-sm font-medium">
              Your value
              <Input ref={field} value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" enterKeyHint="send" placeholder="Calories 1233" className="h-11 text-base md:text-base" />
            </label>
            <Button type="submit" className="h-11 max-sm:w-full" disabled={pending || !text.trim()}>{pending ? "Sending…" : "Send"}</Button>
          </form>
          {metrics.length > 0 ? (
            <div>
              <h2 className="mb-1.5 text-sm text-muted-foreground">Your Metrics</h2>
              <ul className="flex flex-wrap gap-2">
                {metrics.map((m) => (
                  <li key={m.slug} className="max-w-full">
                    <Button type="button" variant="outline" className={BUTTON} onClick={() => { setText(`${m.name} `); field.current?.focus(); }}>{m.name}</Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">You send values for no Metric on this page yet. A Metric Owner or Editor adds you as a Submitter and lets the Metric take values from the web form.</p>
          )}
        </section>
      ) : (
        <p className="max-w-[62ch] text-muted-foreground">Sending a value without being asked is switched off in this Workspace. You still answer what you are asked for.</p>
      )}

      <div ref={result} aria-live="polite" className="flex flex-col gap-3 empty:-mt-8">
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {shown && (
          <>
            <ul className="flex flex-col gap-2">
              {shown.answers.map((a) => (
                <li key={a.part} className={`${CARD} flex flex-col gap-2 break-words`}>
                  {shown.answers.length > 1 && a.words && <p className="text-xs text-muted-foreground">You wrote: {a.words}</p>}
                  <p>{a.text}</p>
                  {a.choices.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {a.choices.map((c, n) => (
                        <Button key={n} type="button" variant="outline" className={BUTTON} disabled={pending} onClick={() => choose(shown, c)}>{c.label}</Button>
                      ))}
                    </div>
                  )}
                  {a.offer && shown.keptId && (
                    <div>
                      <Button type="button" variant="outline" className={BUTTON} disabled={pending} onClick={() => create(shown, shown.keptId!, a)}>Yes, create it</Button>
                    </div>
                  )}
                  {a.undo && <UndoValue key={a.undo.recording} offer={a.undo} onDone={(words) => undone(a.part, words)} />}
                </li>
              ))}
            </ul>
            {shown.keptId && <p className="text-sm text-muted-foreground">This message waits under Kept messages until you finish or discard it.</p>}
          </>
        )}
      </div>

      {kept.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold">Kept messages</h2>
          <p className="mb-2 text-sm text-muted-foreground">These recorded nothing yet. Only you see them. Finish sends one again and asks for what is missing.</p>
          <ul className="flex flex-col gap-2">
            {kept.map((k) => (
              <li key={k.id} className={`${CARD} flex flex-col gap-2`}>
                <p className="break-words">{k.message}</p>
                <p className="text-xs text-muted-foreground">
                  From {k.from}, kept until {k.until}.
                  {k.partly && (shown?.keptId === k.id ? " Part of it was sent. Choose above what is still to be sent." : " Part of it was sent. To send the rest, write only the rest above, then discard this one.")}
                </p>
                <div className="flex flex-wrap gap-2">
                  {on && !k.partly && <Button type="button" variant="outline" className={BUTTON} disabled={pending} onClick={() => finish(k)} aria-label={`Finish: ${k.message}`}>Finish</Button>}
                  <Button type="button" variant="ghost" className={BUTTON} disabled={pending} onClick={() => discard(k.id)} aria-label={`Discard: ${k.message}`}>Discard</Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {choices.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold">Remembered choices</h2>
          <p className="mb-2 text-sm text-muted-foreground">What you meant when several Metrics fitted your words. Only you see them. Remove one and Ziffr asks again.</p>
          <ul className="flex flex-col gap-2">
            {choices.map((c) => (
              <li key={c.id} className={`${CARD} flex flex-wrap items-center justify-between gap-2`}>
                <span className="min-w-0 break-words">“{c.words}” means {c.metric ? c.metric.name : "a Metric you no longer send values for"}</span>
                <Button type="button" variant="ghost" className={BUTTON} disabled={pending} onClick={() => run(() => forgetChoice(c.id), () => {})} aria-label={`Remove the choice for ${c.words}`}>Remove</Button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
