"use client";
// First Steps as the browser runs it (spec 0067; GLOSSARY: First Steps): which screen shows, the answers kept so far,
// and each step as an entry in the browser's history, so that a reload and the browser's Back both work.
import { useEffect, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { FIRST_STEPS_PATH, NO_ANSWERS, offersSets, questionScreens, screenBefore, screenFor, type FirstStepsAnswers, type FirstStepsScreen } from "@ziffr/core/first-steps-screens";
import { useConfirm } from "@/components/confirm-dialog";
import { setNewWorkspaceName } from "@/lib/new-workspace-name";
import { browserDefaults } from "./browser";
import { leaveFirstSteps } from "./actions";
import { draftKey, dropDraft, keepDraft, loadDraft } from "./draft";
import { Refusal } from "./refusal";
import { SCREENS } from "./screens/registry";
import type { FirstStepsContext } from "./screens/types";
import { Shell } from "./shell";
import { Welcome } from "./welcome";

const never = () => () => {};

/** The words for a plan that holds its Workspaces already. */
const planFullWords = (allowance: number) => `Your plan has ${allowance === 1 ? "one Workspace" : `${allowance} Workspaces`}. To add another, upgrade your plan, or keep working in the Workspace you have.`;

/** First Steps. Drawn in the browser only: what shows depends on what this browser has kept. */
export function FirstStepsFlow({ context }: { context: FirstStepsContext }) {
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  // As the page was first drawn: making the third Workspace of a trial draws the page again with a refusal, which must
  // not replace the screen that is on its way to the new Workspace.
  const [refused] = useState(() => (context.offer?.refused ? context.offer.words : null));
  // A plan already at its Workspace Allowance: no form, the plain words and the way to upgrade (#2105).
  const [full] = useState(() => (context.placement?.kind === "full" ? planFullWords(context.placement.allowance) : null));
  if (!inBrowser) return null;
  // Said before any question, so nobody answers them all and is refused at the end.
  return refused || full ? <Refusal words={(refused ?? full) as string} context={context} upgrade={!refused} /> : <Flow key={context.workspace?.id ?? ""} context={context} />;
}

// How many First Steps entries lie behind this one in the browser's history; a freshly loaded page has none.
const depth = () => (window.history.state as { firstSteps?: number } | null)?.firstSteps ?? 0;

function urlOf(screen: FirstStepsScreen, more: Record<string, string> = {}): string {
  const query = new URLSearchParams(window.location.search);
  query.delete("unsaved");
  query.set("step", screen);
  for (const [name, value] of Object.entries(more)) query.set(name, value);
  return `${window.location.pathname}?${query}`;
}

function Flow({ context }: { context: FirstStepsContext }) {
  const made = context.workspace;
  const key = draftKey(context.personId, made?.id ?? null);
  // The Workspace's own answers once it exists, else what the browser says about the day and the money.
  const fresh = (): FirstStepsAnswers => made
    ? made.answers
    : { ...NO_ANSWERS, ...browserDefaults(navigator.language, Intl.DateTimeFormat().resolvedOptions().timeZone) };
  const [answers, setAnswers] = useState(() => loadDraft(key) ?? fresh());
  // Once the Workspace exists, the sets follow whom it says it is for, not a changed answer that is not saved yet.
  const sets = offersSets(made ? made.answers.who : answers.who);
  const step = useSearchParams().get("step");
  const screen = screenFor(step, answers.who, made?.resume ?? null, sets);
  // A newcomer is welcomed before the first question; not who has a Workspace already, nor who has answered before.
  const newcomer = made === null && !context.hasWorkspace;
  const welcome = newcomer && step === null && !answers.who;
  const { confirm, dialog } = useConfirm();

  // A page the browser brings back from its memory may show the Workspace as not made yet: load it anew.
  useEffect(() => {
    const again = (e: PageTransitionEvent) => { if (e.persisted) window.location.reload(); };
    window.addEventListener("pageshow", again);
    return () => window.removeEventListener("pageshow", again);
  }, []);

  // Before the Workspace exists, the frame shows its name as it is typed (spec 0093).
  useEffect(() => {
    if (made) return;
    setNewWorkspaceName(answers.name);
    return () => setNewWorkspaceName("");
  }, [made, answers.name]);

  // Leaving by the app frame (sidebar, tabs, search) is leaving on purpose too, so it is noted like Finish later. A
  // closed tab or a page loaded anew is not: Home then leads the Owner back once. The wait lets the address change
  // first, and tells a real leave from React drawing this again in place.
  const madeId = made?.id ?? null;
  useEffect(() => {
    if (!madeId) return;
    return () => {
      window.setTimeout(() => {
        if (window.location.pathname !== FIRST_STEPS_PATH) void leaveFirstSteps(madeId).catch(() => {});
      });
    };
  }, [madeId]);

  function update(patch: Partial<FirstStepsAnswers>): FirstStepsAnswers {
    const kept = { ...answers, ...patch };
    setAnswers(kept);
    keepDraft(key, kept);
    return kept;
  }
  function go(to: FirstStepsScreen, query?: Record<string, string>) {
    window.history.pushState({ firstSteps: depth() + 1 }, "", urlOf(to, query));
  }
  function next(patch: Partial<FirstStepsAnswers>) {
    const questions = questionScreens(update(patch).who);
    go(questions[questions.indexOf(screen) + 1] ?? "workspace");
  }
  function back() {
    if (depth() > 0) return window.history.back();
    // Opened or reloaded here: step to the screen before this one.
    window.history.replaceState({ firstSteps: 0 }, "", urlOf(screenBefore(screen, answers.who, sets)));
  }
  // Start over forgets everything this browser kept.
  function forget() {
    dropDraft(key);
  }
  // Leaving on purpose is noted first, so that Home does not lead the Owner back; the way out never waits on its success.
  function away(url: string) {
    const noted = made ? leaveFirstSteps(made.id).catch(() => {}) : Promise.resolve();
    void noted.finally(() => window.location.assign(url));
  }
  function leave(url: string) {
    dropDraft(key);
    away(url);
  }
  async function startOver() {
    if (made && !(await confirm({ title: "Start the questions again?", description: "Nothing you made is deleted.", confirmLabel: "Start over", destructive: false }))) return;
    forget();
    setAnswers(fresh());
    go("who");
  }

  const Screen = SCREENS[screen];
  return (
    <Shell screen={welcome ? "welcome" : screen} made={made !== null} home={context.hasWorkspace} onBack={welcome || (screen === "who" && !(newcomer && depth() === 1)) ? null : back} onStartOver={() => void startOver()} onLater={() => away("/")}>
      {welcome
        ? <Welcome trial={context.trial ?? null} onStart={() => go("who")} />
        : <Screen key={screen} context={context} answers={answers} update={update} go={go} next={next} leave={leave} />}
      {dialog}
    </Shell>
  );
}
