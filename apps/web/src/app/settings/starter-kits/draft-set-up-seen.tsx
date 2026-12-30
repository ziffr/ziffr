// What the words of "Set-up questions" become on the screens of whoever sets the Starter Kit up (spec 0068; GLOSSARY:
// Pack Draft, Starter Kit, Position, Repeat): the preview beside the fields, with the same numbers. The screens and
// their order come from the same pure place the real set-up and "Try it" ask (startSteps), over the saved file with the
// words typed now in the place of the saved ones. Drawn in the browser as text.
import { startSteps, type StartDeclarations, type StartRoom, type StartStep } from "@ziffr/core/pack-start-steps";
import type { SetUpState } from "./describe-set-up";
import { SeenPart, Spot } from "./draft-seen";

/** The made-up Workspace of the preview: nothing limits it. */
const ROOM: StartRoom = { metrics: null, trial: null, practice: false };

/** The number of each group of fields the draft has, by the first part of its fields' names. */
export function setUpMarks(state: SetUpState): Record<string, number> {
  const has = ["line", "happens", "needs", state.repeats.length > 0 && "repeats", state.positions.length > 0 && "positions", state.numbers.length > 0 && "asks"].filter((g): g is string => Boolean(g));
  return Object.fromEntries(has.map((g, i) => [g, i + 1]));
}

/** The saved file's declarations with the words typed now. */
function typed(d: StartDeclarations, { setUp }: SetUpState): StartDeclarations {
  const written = (lines?: string[]) => (lines ?? []).map((l) => l?.trim() ?? "").filter(Boolean);
  return {
    ...d,
    setUp: { ...d.setUp, line: setUp.line?.trim() ?? "", happens: written(setUp.happens), needs: written(setUp.needs) },
    positions: d.positions?.map((p) => ({ ...p, question: setUp.positions?.[p.key]?.question?.trim(), hint: setUp.positions?.[p.key]?.hint?.trim() })),
    repeats: d.repeats?.map((r) => ({ ...r, question: setUp.repeats?.[r.key]?.question?.trim() })),
    metrics: d.metrics.map((m) => {
      const ask = setUp.asks?.[m.key];
      return { ...m, ask: ask ? { question: ask.question?.trim() || "Your question", name: ask.name?.trim() || "Short name", every: ask.every ?? "quarter" } : undefined };
    }),
  };
}

const Note = ({ children }: { children: React.ReactNode }) => <p className="text-xs text-muted-foreground italic">{children}</p>;
/** A field of the installer's screen, drawn only: nothing is typed here. */
const Field = ({ label }: { label: string }) => (
  <div>
    <p className="text-xs">{label}</p>
    <div aria-hidden className="mt-0.5 h-6 rounded-[var(--radius-control)] border border-border bg-muted" />
  </div>
);

/** A line of the list on the first screen. */
function Listed({ title, items, none }: { title: string; items: string[]; none: string }) {
  if (!items.length) return <p className="text-xs text-muted-foreground">{none}</p>;
  return (
    <div>
      <p className="text-xs text-muted-foreground">{title}</p>
      <ul className="list-disc pl-4 text-xs">{items.map((item, i) => <li key={i}>{item}</li>)}</ul>
    </div>
  );
}

/** The installer's screens, one after another. `at` is the field that has the focus. */
export function SetUpSeen({ declarations, state, at }: { declarations: StartDeclarations; state: SetUpState; at: string | null }) {
  const marks = setUpMarks(state);
  const group = at?.split(".")[0];
  const spot = (g: string, children: React.ReactNode) => <Spot n={marks[g]} on={group === g}>{children}</Spot>;
  const steps = startSteps(typed(declarations, state), ROOM);
  const first = steps.find((s): s is Extract<StartStep, { step: "preview" }> => s.step === "preview")!;
  const lines = steps.filter((s): s is Extract<StartStep, { step: "lines" }> => s.step === "lines");
  const who = steps.filter((s): s is Extract<StartStep, { step: "who" }> => s.step === "who");
  const numbers = steps.find((s): s is Extract<StartStep, { step: "numbers" }> => s.step === "numbers");
  // A Position nothing is assigned to, or asked inside a list, has no screen of its own.
  const unasked = state.positions.filter((p) => !who.some((s) => s.position === p.key) && !lines.some((s) => s.others.some((o) => o.position === p.key)));
  return (
    <>
      <SeenPart title="First screen">
        <p className="font-semibold">{first.name}</p>
        {spot("line", <><p className="text-xs">{first.line || "Your sentence"}</p><Note>Also replaces your sentence on the card and the kit&rsquo;s page.</Note></>)}
        <p aria-hidden className="inline-block rounded-[var(--radius-control)] bg-muted px-2 py-1 text-xs">Use this Starter Kit</p>
        {spot("happens", <><Listed title={first.heading} items={first.happens} none="Nothing listed" /><Note>Also under &ldquo;How it works&rdquo; on the kit&rsquo;s page.</Note></>)}
        {spot("needs", <><Listed title="You need" items={first.needs} none="Nothing listed" /><Note>Also on the kit&rsquo;s page.</Note></>)}
      </SeenPart>
      {lines.map((s) => (
        <SeenPart key={s.repeat} title={`List: ${s.name}`}>
          {spot("repeats", <p className="text-xs font-semibold">{s.question}</p>)}
          <Field label={s.asksName ? "Name" : "Who"} />
          {s.others.map((o) => <div key={o.position}>{spot("positions", <Field label={o.question} />)}</div>)}
          {s.person && <Note>Your question for {s.person.name} is not shown: each line asks &ldquo;Who&rdquo;.</Note>}
        </SeenPart>
      ))}
      {who.map((s) => (
        <SeenPart key={s.position} title={`Who: ${s.name}`}>
          {spot("positions", <><p className="text-xs font-semibold">{s.question}</p>{s.hint && <p className="text-xs text-muted-foreground">{s.hint}</p>}</>)}
          <p className="text-xs text-muted-foreground">I do / Someone already here / Someone else</p>
          <Note>Your words change the question; it is asked either way.</Note>
        </SeenPart>
      ))}
      {state.positions.length > 0 && unasked.length > 0 && <Note>Not asked, as nothing is assigned to it: {unasked.map((p) => p.name).join(", ")}.</Note>}
      {numbers && (
        <SeenPart title="Targets">
          {numbers.asks.map((a) => (
            <div key={a.metric}>{spot("asks", <><p className="text-xs font-semibold">{a.question}</p><Field label={a.field} /><Note>The answer becomes the target of {a.name}.</Note></>)}</div>
          ))}
        </SeenPart>
      )}
    </>
  );
}
