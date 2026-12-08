// The welcome before the first question of First Steps (GLOSSARY: First Steps, Trial Workspace, Trial Limit): a welcome
// (thanks for trying only where there is a trial), what a trial holds (the Installation's own numbers, only where the new Workspace is a trial), where things are, and
// one button.
import type { TrialWelcome } from "@ziffr/core/trial-welcome";
import { Button } from "@/components/ui/button";
import { ScreenHeading } from "./parts";

const PLACES: [string, string][] = [
  ["Home", "What needs you today."],
  ["Metrics", "Every number and its history."],
  ["Dashboards and Decks", "Show the numbers to others."],
  ["Schedule", "When Ziffr asks whom."],
];

/** A raised card, as the choices of the questions that follow. */
const CARD = "rounded-[var(--radius-card)] border border-border bg-card p-4 text-card-foreground shadow-[var(--shadow-card)]";

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

function afterwards(t: TrialWelcome): string {
  if (t.keeps) return `After ${days(t.days)} your Workspace stays and nothing is deleted. Without a paid plan, its limits may then be smaller.`;
  const gone = t.graceDays > 0
    ? `You then have ${days(t.graceDays)} to download your numbers before the Workspace is deleted.`
    : "The Workspace is then deleted.";
  return `The trial ends after ${days(t.days)}. ${gone} Upgrade before it is deleted and everything is kept.`;
}

const releaseWords = (n: number) =>
  n > 0 ? `So are Release Lists, to send chosen numbers to up to ${n} ${n === 1 ? "person" : "people"} outside your Workspace. ` : "";

/** The welcome page. */
export function Welcome({ trial, onStart }: { trial: TrialWelcome | null; onStart: () => void }) {
  return (
    <>
      <ScreenHeading title={trial ? "Welcome to Ziffr. Thank you for trying it." : "Welcome to Ziffr."}>Ziffr keeps the record of your numbers. It asks the right people for them, and shows you how they move over time.</ScreenHeading>
      {trial && (
        <section className="mb-8">
          <h2 className="mb-3 text-base font-semibold">Your free trial: {days(trial.days)}, no card needed</h2>
          <ul className="grid gap-3 sm:grid-cols-3">
            {([[trial.metrics, "numbers to track (Metrics)"], [trial.people, "people, you included"], [trial.messagesPerDay, "messages a day by email, Slack or Telegram"]] as const).map(([n, words]) => (
              <li key={words} className={CARD}>
                <span className="block text-2xl font-semibold tabular-nums">{n}</span>
                <span className="block text-sm text-muted-foreground">{words}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted-foreground">Dashboards, decks, shared view links and a connected AI assistant are included. {releaseWords(trial.releaseRecipients)}{afterwards(trial)}</p>
        </section>
      )}
      <section className="mb-8">
        <h2 className="mb-3 text-base font-semibold">Where you find things</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {PLACES.map(([name, words]) => (
            <li key={name} className={CARD}>
              <span className="block text-sm font-semibold">{name}</span>
              <span className="block text-sm text-muted-foreground">{words}</span>
            </li>
          ))}
        </ul>
      </section>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" className="min-h-11 w-full sm:w-auto" onClick={onStart}>Set up my Ziffr</Button>
        <span className="text-sm text-muted-foreground">About two minutes</span>
      </div>
    </>
  );
}
