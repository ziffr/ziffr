// GLOSSARY: Variance table, Sample Data. The small picture on the card of the Variance table widget (spec 0126), in the Gallery and in a dashboard's Add widget panel: a sketch with made-up
// Metrics, never a Metric of the Workspace. The verdict is a sign and a word as well as a colour.
const SAMPLE = [
  { name: "Revenue", line: "€ 412 k of € 400 k · last period € 391 k", variance: "+ € 12 k above target (better)", tone: "text-good" },
  { name: "Churn", line: "2.4 % of 2.0 % · last period 2.1 %", variance: "+ 0.4 pts above target (worse)", tone: "text-bad" },
  { name: "Support tickets", line: "no value of 120 · last period 134", variance: "no value", tone: "text-muted-foreground" },
];

/** The Variance table widget drawn as a sketch of itself, with made-up Metrics. */
export function VarianceTablePicture() {
  return (
    <div aria-hidden className="relative w-full overflow-hidden rounded-[var(--radius-card)] bg-[var(--muted)] p-3 pt-6 text-xs select-none">
      <ul className="flex flex-col gap-1.5">
        {SAMPLE.map((r) => (
          <li key={r.name}>
            <p className="flex justify-between gap-2"><span className="font-medium">{r.name}</span><span className={`font-medium ${r.tone}`}>{r.variance}</span></p>
            <p className="text-muted-foreground">{r.line}</p>
          </li>
        ))}
      </ul>
      <span className="absolute top-1 right-1 rounded-[var(--radius-control)] bg-[var(--card)] px-1.5 py-0.5 text-[10px] text-muted-foreground card-edge">Sample data</span>
    </div>
  );
}
