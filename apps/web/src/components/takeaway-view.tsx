// A Takeaway as a person reads it (GLOSSARY: Takeaway): the sentence first, then how sure, then what was done differently, what it is based on,
// the cautions and assumptions, the one footer line (the order of spec 0041, "The Takeaway format"), and Show the values for the numbers behind it. The words are the core's (takeaways/); this only lays them
// out, so a Metric page and a dashboard widget say the same thing. A refusal shows its words and nothing else.
// With a `picture` (the Analysis Canvas, ticket #2839) the answer is read first: the state, the sentence and its cautions, or the
// refusal, in larger type; then the picture; then the rest, in the same order.
import type { ReactNode } from "react";
import { judgementWords } from "@ziffr/core/takeaways/judging-words";
import type { Takeaway } from "@ziffr/core/takeaways/takeaway";
import { HowSureButton, JudgementRow } from "@/components/judgement-row";

/** A Takeaway: the sentence (or the refusal), notes, its basis, cautions, assumptions, the footer, and Show the values; `children` go inside Show the values. */
export function TakeawayView({ takeaway: t, children, id, picture }: { takeaway: Takeaway; children?: ReactNode; /** An id for the words, so a chart can be described by them; with a `picture` it names the answer above it. */ id?: string; /** Drawn under the answer and above everything else, which then reads first. */ picture?: ReactNode }) {
  const first = picture !== undefined;
  const block = "mt-1 space-y-1 widget-text-sm text-muted-foreground";
  if (t.kind === "refusal") {
    const refusal = <p id={id} className={first ? "mt-1 text-base text-foreground" : "mt-1 widget-text-sm text-muted-foreground"}>{t.refusal}</p>;
    return first ? <div className="space-y-3">{refusal}{picture}</div> : refusal;
  }
  const words = judgementWords(t);
  const answer = (
    <>
      {/* What was found leads; how sure we are follows it. */}
      <p className={first ? "text-base font-medium text-foreground" : "text-base font-medium text-foreground widget-text-sm"}>{t.sentence}</p>
      {words && <JudgementRow words={words} />}
      {/* What the check can see and what would help (spec 0109): the core's own lines. */}
      {t.sees && <p className="widget-text-xs">{t.sees}</p>}
      {t.help && <p className="widget-text-xs">{t.help}</p>}
    </>
  );
  const notes = (
    <>
      {t.notes.map((n) => <p key={n} className="widget-text-xs">{n}</p>)}
      {t.basis && <p className="widget-text-xs">{t.basis[0].toUpperCase() + t.basis.slice(1)}.</p>}
    </>
  );
  const cautions = t.cautions.map((c) => <p key={c} className="widget-text-xs text-[var(--color-warn,inherit)]">{c}</p>);
  const rest = (
    <>
      {t.assumptions.map((a) => <p key={a} className="widget-text-xs">{a}</p>)}
      {words && <HowSureButton words={words} />}
      {t.track && <p className="widget-text-xs">{t.track}</p>}
      {t.footer && <p className="widget-text-xs">{t.footer}</p>}
      <details className="widget-text-xs">
        <summary className="cursor-pointer">Show the values</summary>
        <dl className="mt-1 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-0.5">
          {t.numbers.map((n) => (
            <div key={n.label} className="contents">
              <dt>{n.label}</dt>
              <dd className="fig">{n.text}</dd>
            </div>
          ))}
        </dl>
        {children}
      </details>
    </>
  );
  if (!first) return <div id={id} className={block}>{answer}{notes}{cautions}{rest}</div>;
  return (
    <div className="space-y-3">
      <div id={id} className={block}>{answer}{cautions}</div>
      {picture}
      <div className={block}>{notes}{rest}</div>
    </div>
  );
}

/** The "How sure are we?" button of a Takeaway by itself, for a screen that draws its own headline. */
export function HowSure({ takeaway }: { takeaway: Parameters<typeof judgementWords>[0] }) {
  const words = judgementWords(takeaway);
  return words ? <HowSureButton words={words} /> : null;
}

/** A Takeaway in a list, such as a Heads-up: what was found and one line of how sure. Everything it rests on (basis, cautions,
 * values) waits behind that line, with the link to how Ziffr judges. */
export function TakeawayBrief({ takeaway: t }: { takeaway: Takeaway }) {
  if (t.kind === "refusal") return <p>{t.refusal}</p>;
  const words = judgementWords(t);
  const more = [t.basis && `${t.basis[0].toUpperCase()}${t.basis.slice(1)}.`, t.sees, t.help, ...t.notes, ...t.cautions, ...t.assumptions, t.track, t.footer].filter((l): l is string => Boolean(l));
  return (
    <div>
      <p className="text-base font-medium text-foreground">{t.sentence}</p>
      {words && (
        <HowSureButton words={words} trigger={<span><span aria-hidden className="tracking-widest">{words.dots}</span> <span className="sr-only">{words.aria}</span><span aria-hidden>{words.sure}</span> · why?</span>}>
          {more.map((l) => <p key={l} className="text-sm text-muted-foreground">{l}</p>)}
          <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,auto)] gap-x-3 gap-y-1 text-sm">
            {t.numbers.map((n) => (
              <div key={n.label} className="contents">
                <dt className="break-words">{n.label}</dt>
                <dd className="fig break-words text-right">{n.text}</dd>
              </div>
            ))}
          </dl>
        </HowSureButton>
      )}
    </div>
  );
}
