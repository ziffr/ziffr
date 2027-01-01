// The trial's facts on the last screen of First Steps (spec 0093; GLOSSARY: First Steps, Trial Workspace, Trial Limit):
// the Installation's own numbers, drawn only where the Workspace is a trial.
import type { TrialWelcome } from "@ziffr/core/trial-welcome";

/** A raised card, as the choices of the steps. */
const CARD = "rounded-[var(--radius-card)] border border-border bg-card p-4 text-card-foreground shadow-[var(--shadow-card)]";

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

function afterwards(t: TrialWelcome, ends: string | null | undefined): string {
  // The day, where known, is the truer one: a later Workspace joins a trial that is already running.
  const paid = `${ends ? `Your trial ends on ${ends}. After that` : `After ${days(t.days)}`}, continue on a paid Business plan and keep all features`;
  // "Free" is only true where the Installation keeps a Workspace whose trial has ended.
  if (t.keeps) return `${paid}, or on Free: your Workspace stays and nothing is deleted, but its limits may then be smaller and it has no analyses.`;
  const gone = t.graceDays > 0
    ? `you then have ${days(t.graceDays)} to download your numbers before the Workspace is deleted`
    : "the Workspace is then deleted";
  return `${paid}. Otherwise the trial ends and ${gone}. Upgrade before it is deleted and everything is kept.`;
}

const releaseWords = (n: number) =>
  n > 0 ? `So are Release Lists, to send chosen numbers to up to ${n} ${n === 1 ? "person" : "people"} outside your Workspace. ` : "";

/** What a trial holds and what happens afterwards. */
export function TrialFacts({ trial, ends }: { trial: TrialWelcome; ends?: string | null }) {
  return (
    <section aria-labelledby="fs-trial">
      <h2 id="fs-trial" className="mb-3 text-base font-semibold">You are on a free {trial.days}-day Business trial, no card needed</h2>
      <ul className="grid gap-3 sm:grid-cols-3">
        {([[trial.metrics, "numbers to track (Metrics)"], [trial.people, "people, you included"], [trial.messagesPerDay, "messages a day by email, Slack or Telegram"]] as const).map(([n, words]) => (
          <li key={words} className={CARD}>
            <span className="block text-2xl font-semibold tabular-nums">{n}</span>
            <span className="block text-sm text-muted-foreground">{words}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-muted-foreground">Dashboards, decks, all sixteen analyses, shared view links and a connected AI assistant are included. {releaseWords(trial.releaseRecipients)}</p>
      <p className="mt-3 text-sm">{afterwards(trial, ends)}</p>
      <p className="mt-3 text-sm text-muted-foreground">Someone outside your company&apos;s email domain whom you name to send values is written down, and asked once you have sent one value of your own. This keeps trials from being used to send unwanted mail.</p>
      {trial.tips && (
        <p className="mt-3 text-sm text-muted-foreground">
          While you try Ziffr, and on a paid plan afterwards, we send you short tips by email about what it can do, unless you turned them off or stopped Ziffr&apos;s other emails. You can stop them at any time.
          {trial.tips.privacy && <> <a href={trial.tips.privacy} target="_blank" rel="noopener" className="underline underline-offset-4 hover:text-foreground max-md:inline-flex max-md:min-h-11 max-md:items-center">Privacy notice</a></>}
        </p>
      )}
    </section>
  );
}
