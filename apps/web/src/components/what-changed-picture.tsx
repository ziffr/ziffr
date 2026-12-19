// GLOSSARY: What changed (Metrics), Sample Data. The small picture on the card of the What changed widget (spec 0126), in the Gallery and in a dashboard's Add widget panel:
// a sketch with made-up Metrics, never a Metric of the Workspace. The tone is told by an arrow and a word as well as its colour.
const SAMPLE: { name: string; arrow: string; word: string; phrase: string; tone: string }[] = [
  { name: "Weekly sign-ups", arrow: "↑", word: "up", phrase: "highest in 14 months", tone: "text-good" },
  { name: "Support tickets", arrow: "↑", word: "up", phrase: "above its usual range", tone: "text-bad" },
  { name: "Churn", arrow: "↓", word: "down", phrase: "lowest in 9 months", tone: "text-good" },
];

/** The What changed widget drawn as a sketch of itself, with made-up Metrics. */
export function WhatChangedPicture() {
  return (
    <div aria-hidden className="relative w-full overflow-hidden rounded-[var(--radius-card)] bg-[var(--muted)] p-3 pt-6 text-xs select-none">
      <ul className="space-y-1.5">
        {SAMPLE.map((r) => (
          <li key={r.name} className="flex items-center gap-2">
            <span className={`w-3 shrink-0 font-bold ${r.tone}`}>{r.arrow}</span>
            <span className="min-w-0 flex-1 truncate">{r.name}</span>
            <span className="text-muted-foreground">{r.word}, {r.phrase}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-muted-foreground">9 more are steady</p>
      <span className="absolute top-1 right-1 rounded-[var(--radius-control)] bg-[var(--card)] px-1.5 py-0.5 text-[10px] text-muted-foreground card-edge">Sample data</span>
    </div>
  );
}
