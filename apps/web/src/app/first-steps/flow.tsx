"use client";
// First Steps as the browser runs it (spec 0067, 0093; GLOSSARY: First Steps): which screen shows, the answers kept so far,
// and each step as an entry in the browser's history, so that a reload and the browser's Back both work.
import { useEffect, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { FIRST_STEPS_PATH, finishTo, NO_ANSWERS, screenBefore, screenFor, type FirstStepsAnswers, type FirstStepsScreen } from "@ziffr/core/first-steps-screens";
import { setNewWorkspaceName } from "@/lib/new-workspace-name";
import { browserDefaults } from "./browser";
import { leaveFirstSteps } from "./actions";
import { NameScreen } from "./name-screen";
import { draftKey, dropDraft, keepAbout, keepDraft, loadAbout, loadDraft, type AboutAnswers } from "./draft";
import { PracticeLine } from "./practice-line";
import { Refusal } from "./refusal";
import { SCREENS } from "./screens/registry";
import type { FirstStepsContext } from "./screens/types";
import { Column, Shell } from "./shell";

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
  const [about, setAbout] = useState<AboutAnswers>(() => made
    // A company that could not be saved when the Workspace was made is still here to send again.
    ? { name: context.personName, company: loadAbout(key)?.company ?? "", area: context.clean?.area ?? "", industry: context.clean?.industry ?? "" }
    // One more Workspace is never asked About you, so what an earlier try left in this browser is not read or sent.
    : (context.hasWorkspace ? null : loadAbout(key)) ?? { name: context.personName, company: "", area: "", industry: "" });
  const step = useSearchParams().get("step");
  // Someone who starts one more Workspace has seen the plan and answered About you: they begin at the Workspace.
  // Where they stood when the page was opened: making the Metric draws the page again and must not move the screen.
  const [resume] = useState(made?.resume ?? null);
  const screen = !made && context.hasWorkspace ? "workspace" : screenFor(step, resume);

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

  // Leaving by the app frame (sidebar, tabs, search) is leaving on purpose too, so it is noted like Not now and Finish later. A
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

  function update(patch: Partial<FirstStepsAnswers>) {
    const kept = { ...answers, ...patch };
    setAnswers(kept);
    keepDraft(key, kept);
  }
  function updateAbout(patch: Partial<AboutAnswers>) {
    const kept = { ...about, ...patch };
    setAbout(kept);
    // Once the Workspace exists the server has them, and this is only the form's state.
    if (!made) keepAbout(key, kept);
  }
  function go(to: FirstStepsScreen, query?: Record<string, string>) {
    window.history.pushState({ firstSteps: depth() + 1 }, "", urlOf(to, query));
  }
  function back() {
    if (depth() > 0) return window.history.back();
    // Opened or reloaded here: step to the screen before this one.
    window.history.replaceState({ firstSteps: 0 }, "", urlOf(screenBefore(screen)));
  }
  // Leaving on purpose is noted first, so that Home does not lead the Owner back; the way out never waits on its success.
  // Where that ends First Steps, the last screen comes first and its button goes on to the page asked for.
  function away(url: string) {
    const noted = made ? leaveFirstSteps(made.id).catch(() => {}) : Promise.resolve();
    const to = made && screen !== "finish" ? finishTo(url) : null;
    if (to) return go("finish", { to });
    void noted.finally(() => window.location.assign(url));
  }
  function leave(url: string) {
    dropDraft(key);
    away(url);
  }
  // The screens a step opens with have no Back of their own unless the person stepped to them.
  const inner = screen === "sets" || screen === "set" || screen === "own" || depth() > 0;
  const Screen = SCREENS[screen];
  // Sign-in gave no name: it is asked alone, before the plan and everything after it.
  if (!made && !context.hasWorkspace && !context.personName && !about.named) {
    return <Column><NameScreen onNamed={(name) => updateAbout({ name, named: true })} /></Column>;
  }
  return (
    <>
    <Shell
      screen={screen} made={made !== null} home={context.hasWorkspace} hasMetric={made !== null && made.resume !== "start"}
      onBack={inner ? back : null} onChange={(to) => go(to)} onLeave={away}
    >
      <Screen key={screen} context={context} answers={answers} update={update} about={about} updateAbout={updateAbout} go={go} leave={leave} />
    </Shell>
    {!made && context.practice && (screen === "plan" || screen === "workspace") && <PracticeLine practice={context.practice} />}
    </>
  );
}
