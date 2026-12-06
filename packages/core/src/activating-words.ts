// The words of the "Activating your Size" page and its timing (GLOSSARY: Size, Feature Access). Pure, so the page's client
// part may import it; the read that feeds it is plan-status.ts.

/** The Size an Organisation holds now, as Ziffr Cloud pushed it. `endsAt` is the latest end date Feature Access carries for it
 * (null: none), and may include days of grace after a period or a trial, so it is no more than "access is set until". */
export type PlanStatus = { active: boolean; size: string | null; endsAt: string | null };

/** How often the page asks again, in milliseconds. */
export const ACTIVATING_POLL_MS = 2000;
/** How long it asks before it says the Size can take a few minutes, in milliseconds. */
export const ACTIVATING_GIVE_UP_MS = 60_000;

/** What the page tells the person. `trial` is only a hint from the address and decides words, never access. */
export type ActivatingWords = { headline: string; lines: string[]; showLink: boolean };

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The words for the three states: waiting, active, and given up after a minute. A trial never says "paid", shows a date only when
 * Feature Access carries one, and says the card is charged at the end unless the person cancels before. No state offers a purchase. */
export function activatingWords(input: { status: PlanStatus | null; trial: boolean; gaveUp: boolean }): ActivatingWords {
  const { status, trial, gaveUp } = input;
  if (status?.active) {
    const until = status.endsAt ? `Access is set until ${day(status.endsAt)}.` : null;
    if (trial) {
      return {
        headline: "Your 14-day trial is active",
        lines: [...(status.size ? [`Size: ${status.size}.`] : []), ...(until ? [until] : []), "Your card is charged when the trial ends, unless you cancel before."],
        showLink: true,
      };
    }
    return { headline: "Your Size is active", lines: [...(status.size ? [`Size: ${status.size}.`] : []), ...(until ? [until] : [])], showLink: true };
  }
  if (gaveUp) {
    return {
      headline: "Your payment is received",
      lines: ["Your Size can take a few minutes. You do not need to pay again. We tell you by email when it is ready."],
      showLink: false,
    };
  }
  return { headline: "Activating your Size", lines: ["This takes a moment. You can stay on this page."], showLink: false };
}
