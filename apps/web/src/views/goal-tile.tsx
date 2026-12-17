// The Goal tile (GLOSSARY: Goal tile, Rating, Step, Polarity; spec 0122, slice 3): one Rating as a title, its Owner, the latest Step
// with a colour dot, the first sentence of the latest note and a small trend. Every word is drawn as text (labels and notes are untrusted).
import type { CanvasData, Metric } from "@ziffr/core/types";
import { goalTileFacts, type GoalTone } from "@ziffr/core/goal-tile";

// The dot takes its colour from the Design Tokens; a middling or unknown Step is the muted ink, and the label always says it in words.
const DOT: Record<GoalTone, string> = { good: "bg-good", bad: "bg-bad", middling: "bg-muted-foreground/60", neutral: "bg-muted-foreground/40" };

/** The tile of one Rating Metric, from the data the page holds (a View Link or Snapshot holds only the owner name, the Steps and the note extract). */
export function GoalTile({ metric, data }: { metric: Metric; data: CanvasData }) {
  const facts = goalTileFacts(metric, data.series[metric.slug] ?? []);
  const owner = data.people.find((p) => p.id === metric.owner_id)?.name;
  const note = data.goals?.[metric.id]?.note ?? null;
  return (
    <div className="flex h-full min-w-0 flex-col justify-center gap-1.5 p-3 text-sm" data-testid="goal-tile">
      <div className="flex min-w-0 items-center gap-2">
        <span className="min-w-0 flex-1 break-words font-semibold text-foreground">{metric.name}</span>
        {facts.label && (
          <span className="flex shrink-0 items-center gap-1.5 text-foreground">
            <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${DOT[facts.tone]}`} data-tone={facts.tone} />
            <span>{facts.label}</span>
          </span>
        )}
      </div>
      {owner && <span className="break-words text-xs text-muted-foreground">{owner}</span>}
      {!facts.label && <span className="text-xs text-muted-foreground">No check-in yet</span>}
      {note && <p className="line-clamp-2 break-words text-xs text-muted-foreground">{note}</p>}
      {facts.trend.length > 1 && (
        <div className="flex items-center gap-1" role="img" aria-label={`Last ${facts.trend.length} periods: ${facts.trend.map((t) => t.label).join(", ")}`}>
          {facts.trend.map((t) => <span key={t.period} aria-hidden="true" className={`size-2 rounded-full ${DOT[t.tone]}`} />)}
        </div>
      )}
    </div>
  );
}
