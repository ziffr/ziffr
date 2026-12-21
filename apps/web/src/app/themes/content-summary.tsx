// App Content that cannot be changed here (GLOSSARY: Theme, App Content): its colours, fonts and corners as a plain
// summary, for a standard one not yet added and for people who only look.
import { ControlGroup } from "@/components/look-editor-kit";
import { contentLabel } from "@/lib/app-content-draft";
import { currentFont, FONTS, slideTones } from "@ziffr/core/themes";
import type { ThemeTokens } from "@ziffr/core/types";

/** The read-only summary of a Theme, under the same section ids as the editor so a click on the preview still finds them. */
export function ContentSummary({ tokens }: { tokens: ThemeTokens }) {
  const tones = slideTones(tokens);
  const groups: { id: string; label: string; colours: [string, string][] }[] = [
    { id: "surfaces", label: "Surfaces and text", colours: (["canvas", "surface", "ink", "muted", "rule"] as const).map((k) => [contentLabel(k), tokens[k]]) },
    { id: "status", label: "Highlight and status", colours: (["accent", "good", "bad", "band"] as const).map((k) => [contentLabel(k), tokens[k]]) },
    { id: "data", label: "Data colours", colours: tokens.data.map((c, i) => [contentLabel(`data.${i}`), c]) },
    { id: "slide-colours", label: "On slides", colours: [["Cover", tones.cover], ["Cover text", tones["cover-text"]], ["Cover accent", tones["cover-accent"]], ["Soft accent", tones.soft]] },
  ];
  return (
    <>
      {groups.map((g) => (
        <ControlGroup key={g.id} id={g.id} label={g.label}>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-2">
            {g.colours.map(([label, colour]) => (
              <li key={label} className="flex min-w-0 items-center gap-2 text-xs">
                <span aria-hidden className="size-6 shrink-0 rounded-[var(--radius-control)] shadow-[0_0_0_1px_var(--border)]" style={{ background: colour }} />
                <span className="min-w-0 truncate" title={`${label} ${colour}`}>{label}</span>
              </li>
            ))}
          </ul>
        </ControlGroup>
      ))}
      <ControlGroup id="fonts" label="Fonts">
        <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-y-1 text-sm">
          {([["Headlines", tokens.fontHeading], ["Text", tokens.fontBody], ["Figures", tokens.fontFigures]] as const).map(([label, id]) => (
            <div key={label} className="contents"><dt className="text-muted-foreground">{label}</dt><dd className="truncate" style={{ fontFamily: FONTS[currentFont(id)]?.stack }}>{FONTS[currentFont(id)]?.label}</dd></div>
          ))}
        </dl>
      </ControlGroup>
      <ControlGroup id="corners" label="Corners and cards">
        <p className="text-sm">{tokens.radius} px corners, {tokens.cards === "plain" ? "plain cards without an edge" : "cards with a hairline and soft shadow"}</p>
      </ControlGroup>
    </>
  );
}
