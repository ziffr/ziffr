// A whole eval run (ticket #1497; GLOSSARY: Metric): the settings, which scenarios run how often, and the loop that
// writes the report after every run and stops cleanly at the token cap or the time limit, so money already spent is
// never lost. Pure: the caller says how one run is played.
import { Meter } from "./conversation";
import { LANGUAGES } from "./language";
import type { Scenario } from "./scenarios";
import type { StanceScenario } from "./stance";
import type { Check } from "./state";
import { noUsage, type Usage } from "./usage";

/** The model the evals run on unless ZIFFR_EVAL_MODEL says otherwise. */
const DEFAULT_MODEL = "claude-haiku-5-5";
const SUITES = ["scenarios", "stance", "all"] as const;
const GROUPS: readonly string[] = [...LANGUAGES, "mixed"];

/** What the environment asks for. */
export type Settings = {
  model: string; url: string; report: string; strict: boolean;
  suite: (typeof SUITES)[number];
  ids: string[] | null; languages: string[] | null;
  /** Times each scenario runs; null leaves it at once, and three times for a stance scenario. */
  repeat: number | null;
  maxTokens: number | null; minutes: number | null;
};

const list = (value: string | undefined) => {
  const items = (value ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return items.length ? items : null;
};

function positive(env: Record<string, string | undefined>, name: string): number | null {
  if (!env[name]) return null;
  const n = Number(env[name]);
  if (!Number.isInteger(n) || n < 1) throw new Error(`${name} must be a whole number above 0, not "${env[name]}".`);
  return n;
}

/** The settings from the environment (an empty variable counts as unset). A mistake throws before anything is spent. */
export function settingsFrom(env: Record<string, string | undefined>): Settings {
  const suite = (env.ZIFFR_EVAL_SUITE || "scenarios") as Settings["suite"];
  if (!SUITES.includes(suite)) throw new Error(`ZIFFR_EVAL_SUITE is one of ${SUITES.join(", ")}, not "${suite}".`);
  const languages = list(env.ZIFFR_EVAL_LANGUAGES);
  const unknown = languages?.filter((l) => !GROUPS.includes(l));
  if (unknown?.length) throw new Error(`ZIFFR_EVAL_LANGUAGES knows ${GROUPS.join(", ")}, not ${unknown.join(", ")}.`);
  return {
    suite, languages, ids: list(env.ZIFFR_EVAL_SCENARIOS),
    model: env.ZIFFR_EVAL_MODEL || DEFAULT_MODEL, url: env.ZIFFR_TEST_URL || "http://localhost:3000",
    report: env.ZIFFR_EVAL_REPORT || "evals/report.md", strict: Boolean(env.ZIFFR_EVAL_STRICT),
    repeat: positive(env, "ZIFFR_EVAL_REPEAT"), maxTokens: positive(env, "ZIFFR_EVAL_MAX_TOKENS"), minutes: positive(env, "ZIFFR_EVAL_MINUTES"),
  };
}

/** One run of one scenario; `run` counts from 1. */
export type Job = { id: string; language: string; run: number } & ({ scenario: Scenario; stance?: undefined } | { stance: StanceScenario; scenario?: undefined });

type Pick = { id: string; language: string; scenario?: Scenario; stance?: StanceScenario };

// Ids name scenarios of either suite; without ids the suite setting picks.
function chosen(s: Settings, scenarios: Scenario[], stance: StanceScenario[]): Pick[] {
  const all: Pick[] = [
    ...scenarios.map((scenario) => ({ id: scenario.id, language: scenario.language, scenario })),
    ...stance.map((sc) => ({ id: sc.id, language: sc.group, stance: sc })),
  ];
  const unknown = s.ids?.filter((id) => !all.some((p) => p.id === id));
  if (unknown?.length) throw new Error(`No scenario is called ${unknown.join(", ")}.`);
  const inSuite = (p: Pick) => (s.ids ? s.ids.includes(p.id) : s.suite === "all" || s.suite === (p.stance ? "stance" : "scenarios"));
  return all.filter((p) => inSuite(p) && (!s.languages || s.languages.includes(p.language)));
}

/** The runs, every scenario once before any runs a second time, so that a run cut short has still tried each. */
export function plan(s: Settings, scenarios: Scenario[], stance: StanceScenario[]): Job[] {
  const picks = chosen(s, scenarios, stance);
  if (!picks.length) throw new Error("These settings pick no scenario.");
  const times = (p: Pick) => s.repeat ?? (p.stance ? 3 : 1);
  const most = Math.max(...picks.map(times));
  return Array.from({ length: most }, (_, i) => picks.filter((p) => times(p) > i).map((p) => ({ ...p, run: i + 1 }) as Job)).flat();
}

/** How one run went. Unfinished means cut short (cap, time, a crash): its checks say what had already gone wrong. */
export type Outcome = {
  id: string; language: string; stance: boolean; run: number; finished: boolean; note: string;
  checks: Check[]; questions: number; toolCalls: number; called: string[]; toolErrors: string[]; turns: number;
  /** What the person said and what the assistant answered, turn by turn. */
  said: string[]; words: string[]; usage: Usage;
};

/** An outcome of a run that could not even start. */
export const crashed = (job: Job, error: Error): Outcome => ({
  id: job.id, language: job.language, stance: Boolean(job.stance), run: job.run, finished: false, note: `crashed: ${error.message}`,
  checks: [{ name: "the scenario ran", ok: false, detail: error.message }],
  questions: 0, toolCalls: 0, called: [], toolErrors: [], turns: 0, said: [], words: [], usage: noUsage(),
});

/** The run so far: what finished, what was spent, and why it ended early ("" when it did not). */
export type Progress = { outcomes: Outcome[]; planned: number; usage: Usage; stopped: string };

// One run may take this long at most, so a hanging one does not eat the rest.
const RUN_MS = 5 * 60_000;
// This many runs crashing one after another means something is broken (no credit, no app): stop rather than go on.
const CRASHES_MAX = 3;

function whyStop(p: Progress, meter: Meter, end: number): string {
  if (meter.reached()) return "the token cap was reached";
  if (Date.now() >= end) return "the time limit was reached";
  const last = p.outcomes.slice(-CRASHES_MAX);
  return last.length === CRASHES_MAX && last.every((o) => o.note.startsWith("crashed")) ? `${CRASHES_MAX} runs in a row crashed` : "";
}

/** Runs the jobs one after another, calling `write` before the first and after each. */
export async function runSuite(jobs: Job[], s: Settings, runOne: (job: Job, meter: Meter, deadline: number) => Promise<Outcome>, write: (p: Progress) => void): Promise<Progress> {
  const meter = new Meter(s.maxTokens);
  const end = s.minutes ? Date.now() + s.minutes * 60_000 : Number.POSITIVE_INFINITY;
  const progress: Progress = { outcomes: [], planned: jobs.length, usage: meter.spent, stopped: "" };
  write(progress);
  for (const job of jobs) {
    progress.stopped = whyStop(progress, meter, end);
    if (progress.stopped) break;
    progress.outcomes.push(await runOne(job, meter, Math.min(end, Date.now() + RUN_MS)).catch((e: Error) => crashed(job, e)));
    progress.usage = meter.spent;
    write(progress);
  }
  // The last run may itself have been cut short by the cap or the time limit.
  if (!progress.stopped && progress.outcomes.some((o) => !o.finished)) progress.stopped = whyStop(progress, meter, end);
  write(progress);
  return progress;
}
