// GLOSSARY: Overdue board, Sample Data. The small picture on the card of the Overdue board (spec 0126), in the Gallery and in a dashboard's Add widget panel: a sketch with made-up
// Metrics and people, never anything of the Workspace. Lateness is told in words and a sign as well as colour.
const SAMPLE: { name: string; mark: string; words: string; tone: string }[] = [
  { name: "Weekly sign-ups", mark: "!", words: "3 days late", tone: "text-bad" },
  { name: "Support tickets", mark: "!", words: "1 day late", tone: "text-bad" },
  { name: "Cash at bank", mark: "•", words: "due today", tone: "text-foreground" },
  { name: "Churn", mark: "○", words: "due in 2 days", tone: "text-muted-foreground" },
];

/** The Overdue board drawn as a sketch of itself, with made-up Metrics. */
export function OverdueBoardPicture() {
  return (
    <div aria-hidden className="relative w-full overflow-hidden rounded-[var(--radius-card)] bg-[var(--muted)] p-3 pt-6 text-xs select-none">
      <ul className="space-y-2">
        {SAMPLE.map((r) => (
          <li key={r.name} className="flex items-baseline gap-2.5">
            <b aria-hidden className={`w-3 shrink-0 text-center ${r.tone}`}>{r.mark}</b>
            <span className="min-w-0 flex-1 truncate">{r.name}</span>
            <span className={r.tone}>{r.words}</span>
          </li>
        ))}
      </ul>
      <span className="absolute top-1 right-1 rounded-[var(--radius-control)] bg-[var(--card)] px-1.5 py-0.5 text-[10px] text-muted-foreground card-edge">Sample data</span>
    </div>
  );
}
