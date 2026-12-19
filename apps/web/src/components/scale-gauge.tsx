// The Scale gauge (GLOSSARY: Goal tile, Rating, Scale, Step; spec 0124, section 1): the Scale drawn as a semicircle of one segment per Step, worst to best
// from left to right, each in the Step's tone (Design Tokens, from stepTone via the ScaleView), the Steps other than the latest drawn lighter. A needle sits on
// the latest Step and a tick outside the arc marks the target Step. Segmented, never smooth: a Step has no fractions, so the needle points at a segment's middle.
// Every word is drawn as text (Step labels are untrusted); the picture itself carries only numbers and fixed tokens. Drawn from the ScaleView it is given, so a
// Snapshot or View Link holding the Metric as it was draws the Steps and Target it had.
import type { GoalTone } from "@ziffr/core/goal-tile";
import type { ScaleView } from "@ziffr/core/scale-view";
import { cn } from "@/lib/utils";

/** The Design Token colour of a tone as an SVG fill; a middling Step is the warning orange, an unknown one the muted ink. */
const TONE_VAR: Record<GoalTone, string> = { good: "var(--good)", bad: "var(--bad)", middling: "var(--warn)", neutral: "var(--muted-foreground)" };

const CX = 100, CY = 100, OUTER = 88, INNER = 64, GAP = 2.4; // degrees left open between two segments
const at = (deg: number, r: number) => `${(CX + r * Math.cos((deg * Math.PI) / 180)).toFixed(1)} ${(CY - r * Math.sin((deg * Math.PI) / 180)).toFixed(1)}`;

/** One ring segment between two angles (degrees, 180 = the left end, 0 = the right end). */
function ring(from: number, to: number): string {
  return `M${at(from, OUTER)}A${OUTER} ${OUTER} 0 0 1 ${at(to, OUTER)}L${at(to, INNER)}A${INNER} ${INNER} 0 0 0 ${at(from, INNER)}Z`;
}

/** The gauge for one Scale. `current` is the Step number the needle points at (none: grey arc, no needle); `target` the Step number to tick; `now` names the Step for a screen reader. */
export function ScaleGauge({ view, current = null, now, target = null, className }: { view: ScaleView; current?: number | null; now?: string; target?: number | null; className?: string }) {
  const n = view.steps.length;
  if (n < 3) return null; // a two-Step Scale (Yes/No) keeps the bar
  const width = 180 / n;
  const mid = (i: number) => 180 - (i + 0.5) * width;
  const cur = current === null ? -1 : view.steps.findIndex((s) => s.value === current);
  const tgt = target === null ? -1 : view.steps.findIndex((s) => s.value === target);
  const label = `Gauge, worst to best: ${view.many ? `${n} Steps from ${view.ends.worst} to ${view.ends.best}` : view.steps.map((s) => s.label).join(", ")}. ${cur >= 0 ? `Now: ${now ?? view.steps[cur]?.label}.` : "No check-in yet."}`;
  return (
    <svg viewBox="0 0 200 116" role="img" aria-label={label} data-testid="scale-gauge" className={cn("block h-auto w-full", className)}>
      {view.steps.map((s, i) => (
        <path
          key={s.value}
          d={ring(180 - i * width - GAP / 2, 180 - (i + 1) * width + GAP / 2)}
          fill={TONE_VAR[cur < 0 ? "neutral" : s.tone]}
          opacity={cur < 0 ? 0.3 : i === cur ? 1 : 0.42}
          data-tone={cur < 0 ? "neutral" : s.tone}
          data-current={i === cur ? "true" : undefined}
        />
      ))}
      {tgt >= 0 && (
        <path data-testid="scale-gauge-target" d={`M${at(mid(tgt), OUTER + 4)}L${at(mid(tgt), OUTER + 12)}`} stroke="var(--foreground)" strokeWidth={3} strokeLinecap="round" fill="none" />
      )}
      {cur >= 0 && (
        <>
          <path data-testid="scale-gauge-needle" d={`M${CX} ${CY}L${at(mid(cur), 58)}`} stroke="var(--foreground)" strokeWidth={3.5} strokeLinecap="round" fill="none" />
          <circle cx={CX} cy={CY} r={6} fill="var(--foreground)" />
        </>
      )}
    </svg>
  );
}
