// The Ziffr wordmark: the mark beside the name (docs/brand/README.md). Brand artwork, the same for everyone, so nothing
// here depends on who is asking. The colours of the mark never change; the word takes the text colour around it. On a
// dark ground the mark gets a hairline edge, so that its dark board stays visible; a light ground gets none.
import { cn } from "@/lib/utils";
import { WORD_PATH } from "./wordmark.generated";

// The sidebar's ground is whatever `--sidebar` says, which may be dark in a light Appearance too, so the edge's opacity
// follows that colour's lightness: none on a light one.
const SIDEBAR_EDGE = "oklch(from var(--sidebar) 0.97 0.006 70 / calc(clamp(0, (0.5 - l) * 100, 1) * 0.3))";

/** The wordmark, 24 px high unless `className` says otherwise. `ground` says what it stands on: the page (light or dark
 * with the Appearance) or the sidebar. `markOnly` leaves the word out, where there is no room for it. */
export function Wordmark({ ground = "page", markOnly = false, className }: { ground?: "page" | "sidebar"; markOnly?: boolean; className?: string }) {
  return (
    <svg viewBox={markOnly ? "0 0 512 512" : "0 0 1190 512"} role="img" aria-label="Ziffr" className={cn("h-6 w-auto shrink-0", className)}>
      <rect width="512" height="512" rx="112" fill="#1f1917" />
      <rect x="152" y="148" width="208" height="48" fill="#f8f4f1" />
      <polygon points="282,196 360,196 230,316 152,316" fill="#ef8b7b" />
      <rect x="152" y="316" width="208" height="48" fill="#f8f4f1" />
      {/* The edge, one pixel at any size. */}
      <rect
        x="8" y="8" width="496" height="496" rx="104" fill="none" strokeWidth="1" vectorEffect="non-scaling-stroke"
        className={ground === "page" ? "dark:stroke-[#f8f4f1]/30" : undefined} style={ground === "sidebar" ? { stroke: SIDEBAR_EDGE } : undefined}
      />
      {!markOnly && <path fill="currentColor" d={WORD_PATH} />}
    </svg>
  );
}
