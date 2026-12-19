// GLOSSARY: Streak, Sample Data. The small picture on the card of the Streak widget (spec 0126), in the Gallery and in a dashboard's Add widget panel: a sketch with a made-up
// Metric, never a Metric of the Workspace. Each mark is a glyph as well as a colour.
const MARKS = ["✓", "✓", "–", "✓", "✓", "✓", "✕", "○", "✓", "✓", "✓", "✓"];
const TONE: Record<string, string> = { "✓": "text-good", "✕": "text-bad", "–": "text-muted-foreground", "○": "text-muted-foreground" };

/** The Streak widget drawn as a sketch of itself, with a made-up Metric. */
export function StreakPicture() {
  return (
    <div aria-hidden className="relative w-full overflow-hidden rounded-[var(--radius-card)] bg-[var(--muted)] p-3 pt-6 text-xs select-none">
      <p className="font-medium">Monthly sign-ups</p>
      <p className="text-muted-foreground">4 in a row on target</p>
      <ol className="mt-1 grid grid-cols-6 text-base font-bold">
        {MARKS.map((g, i) => <li key={i} className={`text-center ${TONE[g]}`}>{g}</li>)}
      </ol>
      <p className="mt-1 text-muted-foreground">Longest: 6 in a row, ending in 2025</p>
      <span className="absolute top-1 right-1 rounded-[var(--radius-control)] bg-[var(--card)] px-1.5 py-0.5 text-[10px] text-muted-foreground card-edge">Sample data</span>
    </div>
  );
}
