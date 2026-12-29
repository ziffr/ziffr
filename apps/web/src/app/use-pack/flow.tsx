"use client";
// "Use this pack" as the browser runs it (spec 0068; GLOSSARY: Pack): the preview, one question per screen, the check,
// the stepped set-up and the end. Which screens there are, and what they start with, comes from the core's `startSteps`.
// Each question is an entry in the browser's history, so a reload and the browser's Back both work; the answers are kept
// in this tab until the set-up is done. What it reads and what it does come in as props, so that "Try it" (`tryOut`)
// runs the same screens and writes nothing: it takes no step, keeps no answer and leaves the page's address and history
// alone. Someone who saw the preview on the way (`?from=`) starts at the first question; from First Steps the ways back
// and on lead there. `from` only picks among fixed screens. It decides nothing: the server checks every answer again.
import { ComingFlows, flowsMark } from "@/app/kit-offers/flow-list";
import { ONE_BUTTON_PACKS } from "@ziffr/pack/comes-from";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { useConfirm } from "@/components/confirm-dialog";
import { showKeptLooksNotice } from "@/components/looks-notice";
import { FRAME_TAP } from "@/components/guided-frame";
import { Button, buttonVariants } from "@/components/ui/button";
import { shown, isActionError, type ActionError } from "@/lib/action-error";
import type { NumberStyle } from "@ziffr/core/number-style";
import type { PackStartDrawing, PackStartOptions, PackStartResult, PackStartStep } from "@ziffr/core/pack-start";
import type { StartPlan } from "@ziffr/core/pack-start-plan";
import { startSteps, type StartChoices, type StartStep } from "@ziffr/core/pack-start-steps";
import type { PackAskResult } from "@ziffr/core/pack-after-ask";
import type { SetupRun } from "@ziffr/core/pack-setup";
import type { PackPreview } from "@ziffr/core/packs";
import { cn } from "@/lib/utils";
import { filledLines, personName, startAnswers, stepKey, stepTitle, tickedShares, toChoices, type Answers, type LinesStep } from "./answers";
import { CheckScreen } from "./check";
import { PackColumn } from "./column";
import { DoneScreen } from "./done";
import type { InviteActions } from "./invite";
import type { StepActions } from "./next-steps";
import { dropDraft, keepDraft, loadDraft } from "./draft";
import { LinesScreen } from "./lines";
import { NumbersScreen, type Unit } from "./numbers";
import { PreviewScreen, type AddConfirmed } from "./preview";
import { ProvidersScreen } from "./providers";
import { SettingUp } from "./run";
import { SourceScreen } from "./source";
import { FIRST_STEPS_SETS, PACKS_PAGE } from "./paths";
import { WhoScreen } from "./who";

/** What the server tells the screens, and nothing more: what starting this Pack offers this Owner or Admin, what its
 * preview draws, and the names a template download needs. */
export type PackFlowData = {
  options: PackStartOptions;
  /** The Pack's whole Preview, where there is one. */
  view: PackPreview | null;
  drawing: PackStartDrawing | null;
  /** The n8n templates' names, by id. */
  templates: Record<string, string>;
  feeds: { id: string; name: string }[];
  viewer: string;
  /** A kit added from an offer brought a flow for n8n (a Marketplace file says so itself, in `options.flows`). */
  acceptedFlows?: boolean;
  numberStyle: NumberStyle;
};

/** What the screens can ask the server to do. */
export type PackFlowActions = {
  /** Adds a Pack that is not installed yet and has nothing to set up. */
  add?: (confirmed: AddConfirmed) => Promise<void>;
  /** Makes the Hierarchies of an installed Pack that has nothing else to set up. */
  setUpHierarchies?: (installId: number) => Promise<void>;
  /** What the answers would make, without writing anything. */
  check: (choices: StartChoices) => Promise<StartPlan | ActionError>;
  /** One step of the set-up. A try never takes one. */
  takeStep: (choices: StartChoices, run: SetupRun | null) => Promise<PackStartStep | ActionError>;
  /** The first number and the invitations of what was just set up; "Try it" has none. */
  invites?: (installId: number) => InviteActions;
  /** The Pack author's steps to finish outside Ziffr, for what was just set up; "Try it" has none. */
  steps?: (installId: number) => StepActions;
  /** The first request of what was just set up, after a test copy to the person pressing if wanted; "Try it" has none. */
  askNow?: (installId: number, test: boolean) => Promise<PackAskResult | ActionError>;
  /** From First Steps: notes that the Owner leaves it for now. */
  leaveFirstSteps?: () => Promise<unknown>;
};

/** What a try of the screens shows in place of setting up (spec 0068, "Try it"). */
export type PackFlowTry = {
  /** Said above every screen: that this is a try. */
  notice: React.ReactNode;
  /** The way back out. */
  onClose: () => void;
  /** The screen after "Set it up", from the answers: nothing is set up. */
  end: (choices: StartChoices) => React.ReactNode;
};

type Props = {
  data: PackFlowData;
  /** What the screens ask; a try has no step to take. */
  actions: Omit<PackFlowActions, "takeStep"> & Partial<Pick<PackFlowActions, "takeStep">>;
  /** Where the answers are kept in this tab; null keeps nothing. */
  keep: string | null;
  tryOut?: PackFlowTry;
};

const never = () => () => {};

/** The guided set-up. Drawn in the browser only: what shows depends on what this tab has kept. */
export function PackFlow(props: Props) {
  useEffect(showKeptLooksNotice, []);
  const inBrowser = useSyncExternalStore(never, () => true, () => false);
  return inBrowser ? <Flow {...props} /> : null;
}

// How many entries of this flow lie behind this one in the browser's history; a freshly loaded page has none.
const depth = () => (window.history.state as { usePack?: number } | null)?.usePack ?? 0;

function urlOf(key: string): string {
  const query = new URLSearchParams(window.location.search);
  query.set("step", key);
  return `${window.location.pathname}?${query}`;
}

/** Which screen shows, and the ways on and back. The set-up keeps it in the address, one entry of the history for each
 * question; a try keeps it to itself, as it stands over a page of its own. */
function useScreens(keys: string[], blocked: boolean, own: boolean) {
  const query = useSearchParams();
  const asked = query.get("step");
  const [here, setHere] = useState(0);
  const opens = asked === null && query.get("from") !== null ? Math.min(1, keys.length - 1) : Math.max(0, keys.indexOf(asked ?? ""));
  const at = own ? here : blocked ? 0 : opens;
  function go(to: number) {
    if (own) return setHere(to);
    window.history.pushState({ usePack: depth() + 1 }, "", urlOf(keys[to]));
    window.scrollTo(0, 0);
  }
  function back() {
    if (own) return setHere(Math.max(0, at - 1));
    if (depth() > 0) return window.history.back();
    // Opened or reloaded here: step to the screen before this one.
    window.history.replaceState({ usePack: 0 }, "", urlOf(keys[at - 1] ?? keys[0]));
  }
  return { at, go, back };
}

/** The answers, kept in the tab as they change. */
function useAnswers(keep: string | null, steps: StartStep[], room: PackStartOptions["room"]) {
  const [answers, setAnswers] = useState<Answers>(() => {
    const fresh = startAnswers(steps, room);
    return (keep ? loadDraft(keep, fresh, steps) : null) ?? fresh;
  });
  const change = useCallback((next: Answers) => { setAnswers(next); if (keep) keepDraft(keep, next); }, [keep]);
  const reset = () => { setAnswers(startAnswers(steps, room)); if (keep) dropDraft(keep); };
  return { answers, change, reset };
}

/** What the answers would make, asked again whenever they change while the check shows. */
function usePlan(choices: StartChoices | null, check: PackFlowActions["check"]) {
  const asked = choices && JSON.stringify({ ...choices, confirmed: undefined });
  const [got, setGot] = useState<{ asked: string; plan: StartPlan | null; failed: string | null } | null>(null);
  useEffect(() => {
    if (!asked) return;
    let wanted = true;
    check(JSON.parse(asked) as StartChoices).then(
      (r) => { if (wanted) setGot(isActionError(r) ? { asked, plan: null, failed: r.error } : { asked, plan: r, failed: null }); },
      (e) => { if (wanted) setGot({ asked, plan: null, failed: shown(e) }); },
    );
    return () => { wanted = false; };
  }, [asked, check]);
  return got && got.asked === asked ? got : { plan: null, failed: null };
}

function Flow({ data, actions, keep, tryOut }: Props) {
  const { options, numberStyle } = data;
  const { declarations, room, me, people, clock } = options;
  const steps = useMemo(() => startSteps(declarations, room), [declarations, room]);
  const preview = steps[0] as Extract<StartStep, { step: "preview" }>;
  const keys = steps.map(stepKey);
  const { at, go, back } = useScreens(keys, Boolean(options.blocked), Boolean(tryOut));
  const firstSteps = useSearchParams().get("from") === "first-steps" && !tryOut;
  const home = firstSteps ? FIRST_STEPS_SETS : PACKS_PAGE;
  // From First Steps the list of sets is what lies before the first question.
  const stepBack = firstSteps && at === 1 ? () => window.location.assign(FIRST_STEPS_SETS) : back;
  const step = steps[at];
  const { answers, change, reset } = useAnswers(keep, steps, room);
  // The choices being set up, from "Set it up" until it is done or the person goes back to the answers.
  const [sent, setSent] = useState<StartChoices | null>(null);
  const [result, setResult] = useState<PackStartResult | null>(null);
  // Whether "Set it up" added someone who is not in Ziffr yet: nothing can be shared with them for now.
  const [addedPeople, setAddedPeople] = useState(false);
  // "Set up and ask": whether the first request goes when the set-up is done, and the test copy's tick; then what came of it.
  const [test, setTest] = useState(true);
  const [askOnDone, setAskOnDone] = useState<{ test: boolean } | null>(null);
  const [asked, setAsked] = useState<PackAskResult | ActionError | "pending" | null>(null);
  // The Marketplace file this page opened with. A later read of the page may bring another one while the answers, the
  // tick with them, stay: the mark kept here makes the server refuse until the page is loaded again.
  const [lookedAt] = useState(options.fileMark);
  const { confirm, dialog } = useConfirm();
  // One object for the finished set-up, so the panel that reads with it does not start again on every draw.
  const installed = result?.pack.installId;
  const nextSteps = useMemo(() => (installed === undefined ? undefined : actions.steps?.(installed)), [actions, installed]);
  const invites = useMemo(() => (installed === undefined ? undefined : actions.invites?.(installed)), [actions, installed]);

  const choices = toChoices(answers, steps, numberStyle);
  const { plan, failed } = usePlan(step.step === "check" && !sent && !result ? choices : null, actions.check);
  // A try is over at "Set it up": there is nothing to set up.
  const tried = tryOut && sent;
  const over = Boolean(result || tried);

  const next = () => go(at + 1);
  async function startOver() {
    if (!(await confirm({ title: "Start the questions again?", description: "What you typed here is cleared. Nothing you made is deleted.", confirmLabel: "Start over", destructive: false }))) return;
    reset();
    go(0);
  }
  const takeStep = useCallback((run: SetupRun | null) => actions.takeStep!(sent!, run), [actions, sent]);
  const done = useCallback((r: PackStartResult) => {
    if (keep) dropDraft(keep);
    setResult(r);
    setSent(null);
    window.scrollTo(0, 0);
    // Once: the server claims each Metric, so a second press or a reload asks nobody twice.
    if (askOnDone && actions.askNow && asked === null) {
      setAsked("pending");
      actions.askNow(r.pack.installId, askOnDone.test).then(setAsked, (e: unknown) => setAsked({ error: shown(e) }));
    }
  }, [keep, askOnDone, actions, asked]);

  const asks = steps.filter((s) => s.step !== "preview");
  const current = over ? asks.length : sent ? asks.length - 1 : at - 1;
  const lineSteps = steps.filter((s): s is LinesStep => s.step === "lines");
  const rowName = (repeat: string, id: number) => {
    const of = lineSteps.find((s) => s.repeat === repeat);
    const line = of && filledLines(of, answers).find((l) => l.id === id);
    if (!of || !line) return repeat;
    return of.asksName ? line.name : personName(line.person, people);
  };
  const units: Record<string, Unit> = Object.fromEntries((data.drawing?.sample.metrics ?? []).map((m) => [m.key, { unit: m.unit, unit_position: m.unit_position }]));

  // A plain link: what the app shows around the page is read anew, with whatever the set-up made.
  const leave = (href: string, words: string) => <a href={href} className={cn(buttonVariants({ variant: "ghost" }), FRAME_TAP)}>{words}</a>;
  const close = tryOut && <Button type="button" variant="ghost" className={FRAME_TAP} onClick={tryOut.onClose}>Close</Button>;
  const ways = result ? !firstSteps && leave("/", "Go to Home") : sent ? close : (
    <>
      {at > 0 && <Button type="button" variant="ghost" className={FRAME_TAP} onClick={() => void startOver()}>Start over</Button>}
      {close || leave(home, "Finish later")}
    </>
  );

  const shared = { answers, onChange: change, onContinue: next };
  const everyone = { room, me, people };
  function screen() {
    if (tried) return tryOut.end(tried);
    if (result) return <DoneScreen result={result} declarations={declarations} feeds={data.feeds} addedPeople={addedPeople} invites={invites} steps={nextSteps} asked={asked} firstSteps={firstSteps} later={actions.leaveFirstSteps} hasFlows={!!options.flows?.length || !!data.acceptedFlows} />;
    if (sent) return <SettingUp takeStep={takeStep} onDone={done} onChange={() => setSent(null)} />;
    switch (step.step) {
      case "preview":
        return <PreviewScreen button={ONE_BUTTON_PACKS[options.pack.id]?.button} step={preview} view={data.view} drawing={data.drawing} drawn={preview.draws?.kind === "dashboard" ? preview.draws.key : undefined} viewer={data.viewer} numberStyle={numberStyle} blocked={options.blocked} limitHelp={options.limitHelp} unfinished={options.unfinished?.made ?? null} onUse={next} hierarchies={options.hierarchies} setUp={options.pack.installId !== null && actions.setUpHierarchies ? () => actions.setUpHierarchies!(options.pack.installId!) : undefined} add={options.pack.installId === null && actions.add ? { confirms: options, run: (c) => actions.add!(lookedAt ? { ...c, fileMark: lookedAt } : c) } : undefined} exit={tryOut?.onClose ?? home} />;
      case "lines": return <LinesScreen key={keys[at]} step={step} {...shared} {...everyone} />;
      case "who": return <WhoScreen key={keys[at]} step={step} {...shared} {...everyone} />;
      case "providers": return <ProvidersScreen step={step} {...shared} {...everyone} />;
      case "numbers": return <NumbersScreen step={step} {...shared} style={numberStyle} lines={lineSteps} rowName={rowName} units={units} />;
      case "source": return <SourceScreen step={step} {...shared} templates={data.templates} />;
      case "check":
        return (
          <>
          {options.pack.installId === null && <ComingFlows flows={options.flows} accepting="Setting it up" />}
          <CheckScreen
            steps={steps} answers={answers} onChange={change} plan={plan} failed={failed} declarations={declarations} clock={clock} room={room} blocked={options.blocked}
            asksAtOnce={options.asksAtOnce && Boolean(actions.askNow) && !tryOut} test={test} onTest={setTest}
            // A Pack not installed yet is installed by "Set it up", so its confirmations stand here.
            assistantTexts={options.pack.installId === null ? options.assistantTexts : []}
            partner={options.pack.installId === null ? options.partner : undefined}
            terms={options.pack.installId === null ? options.terms : undefined}
            onSetUp={() => {
              setAddedPeople(plan!.contacts.length > 0);
              setAskOnDone(options.asksAtOnce && actions.askNow && !tryOut && plan!.asked.some((a) => a.person !== "me") ? { test } : null);
              // Which Marketplace file was looked at goes along: the server installs that one or none.
              const looked = lookedAt ? { confirmed: { ...choices.confirmed, fileMark: lookedAt } } : {};
              setSent({ ...choices, shares: tickedShares(plan!.shares, answers), ...looked, ...(options.flows?.length ? { confirmed: { ...choices.confirmed, ...looked.confirmed, flows: flowsMark(options.flows) } } : {}) });
            }}
          />
          </>
        );
    }
  }

  return (
    <PackColumn steps={asks.map(stepTitle)} current={current} ways={ways} onBack={result || sent || at === 0 ? null : stepBack} wide={!result && !sent && at === 0} notice={tryOut?.notice}>
      {screen()}
      {dialog}
    </PackColumn>
  );
}
