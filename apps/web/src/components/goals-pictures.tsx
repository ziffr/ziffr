// GLOSSARY: Goals overview, Goal tile, Rating, Step, Sample Data. The small pictures on the cards of the Goals widgets (spec 0124),
// in the Gallery and in a dashboard's Add widget panel. A sketch with made-up Goals, never a Rating of the Workspace: a Preview
// of the real widget would need Ratings to draw, and a card must not send or show any the person has not placed. Colours come from the tone only.
import { cn } from "@/lib/utils";
import { TONE_FILL } from "./scale-bar";

type Tone = "good" | "middling" | "bad";
/** The Goals widgets that have a picture: the six of spec 0124 and the Goal tile. */
export type GoalsPictureKind = "goal" | "goals-overview" | "goals-below-target" | "goals-changes" | "goals-check-ins" | "goals-then-now" | "goals-heatmap";

const SAMPLE: { name: string; tone: Tone; words: string }[] = [
  { name: "Launch the new site", tone: "bad", words: "Behind" },
  { name: "Hire two engineers", tone: "middling", words: "At risk" },
  { name: "Customer interviews", tone: "good", words: "On track" },
];

const dot = (tone: Tone) => <span className={cn("size-2 shrink-0 rounded-full", TONE_FILL[tone])} />;
const line = (width: string) => <span className={cn("h-1.5 rounded-full bg-muted-foreground/30", width)} />;

function Rows({ right }: { right: (i: number) => React.ReactNode }) {
  return (
    <ul className="space-y-1.5">
      {SAMPLE.map((g, i) => (
        <li key={g.name} className="flex items-center gap-2">
          {dot(g.tone)}
          <span className="min-w-0 flex-1 truncate">{g.name}</span>
          {right(i)}
        </li>
      ))}
    </ul>
  );
}

/** One Goals widget drawn as a sketch of itself, with made-up Goals. */
export function GoalsPicture({ kind }: { kind: GoalsPictureKind }) {
  let body: React.ReactNode;
  if (kind === "goal") {
    body = (
      <div className="space-y-2">
        <p className="truncate font-medium">Launch the new site</p>
        <div className="flex h-3 gap-0.5">
          {(["bad", "bad", "middling", "good", "good"] as Tone[]).map((t, i) => <span key={i} className={cn("flex-1 rounded-[3px]", TONE_FILL[t], i === 2 ? "outline-2 outline-offset-1 outline-foreground" : "opacity-40")} />)}
        </div>
        <p className="text-muted-foreground">At risk, checked in on Monday</p>
      </div>
    );
  } else if (kind === "goals-overview") {
    body = (
      <div className="space-y-2">
        <div className="flex h-2.5 gap-0.5">{(["good", "middling", "bad"] as Tone[]).map((t, i) => <span key={t} style={{ flexGrow: [5, 3, 2][i] }} className={cn("basis-0 rounded-[3px]", TONE_FILL[t])} />)}</div>
        <Rows right={(i) => <span className="font-medium">{SAMPLE[i].words}</span>} />
      </div>
    );
  } else if (kind === "goals-below-target") {
    body = <Rows right={(i) => <span className="text-muted-foreground">{[2, 1, 1][i]} {[2, 1, 1][i] === 1 ? "Step" : "Steps"} short</span>} />;
  } else if (kind === "goals-changes") {
    body = <Rows right={(i) => <span className="font-medium">{["Down", "Down", "Up"][i]}</span>} />;
  } else if (kind === "goals-check-ins") {
    body = <Rows right={(i) => <span className="rounded-full bg-muted px-1.5 py-0.5">{["Late", "Due", "Done"][i]}</span>} />;
  } else if (kind === "goals-then-now") {
    body = (
      <svg viewBox="0 0 200 70" className="h-20 w-full" fill="none" strokeWidth="2" strokeLinecap="round">
        <path d="M8 50 L190 18" className="stroke-good" /><path d="M8 24 L190 36" className="stroke-warn" /><path d="M8 18 L190 56" className="stroke-bad" />
      </svg>
    );
  } else {
    const grid: Tone[][] = [["bad", "bad", "middling", "middling", "good"], ["middling", "good", "good", "good", "good"], ["good", "middling", "bad", "middling", "good"]];
    body = (
      <div className="space-y-1">
        {grid.map((r, i) => <div key={i} className="flex gap-1">{r.map((t, j) => <span key={j} className={cn("h-4 flex-1 rounded-[3px]", TONE_FILL[t])} />)}</div>)}
        {line("w-1/2")}
      </div>
    );
  }
  return (
    <div aria-hidden className="relative w-full overflow-hidden rounded-[var(--radius-card)] bg-[var(--muted)] p-3 pt-6 text-xs select-none">
      {body}
      <span className="absolute top-1 right-1 rounded-[var(--radius-control)] bg-[var(--card)] px-1.5 py-0.5 text-[10px] text-muted-foreground card-edge">Sample data</span>
    </div>
  );
}
