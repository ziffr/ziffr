// The slide in the App Content preview (GLOSSARY: Theme, Sample Data): a title, a key figure and a bar chart, on the
// Theme's own slide design, so colours, fonts, logo and footer are judged on a filled slide.
import { currentFont, FONTS, slideDesign, slideTones } from "@ziffr/core/themes";
import type { CanvasData, Theme, ThemeTokens } from "@ziffr/core/types";
import { SlidePreview } from "./slides-editor";

/** Draws the sample slide. `tokens` are the ones the viewer sees (the dark variant where the preview shows it). */
export function SampleSlide({ tokens, theme, data }: { tokens: ThemeTokens; theme: Theme; data: CanvasData }) {
  const design = slideDesign({ ...theme, tokens })!;
  const tones = slideTones(tokens);
  const points = (data.series["sample-revenue"] ?? []).slice(-8);
  const max = Math.max(1, ...points.map((p) => p.value));
  const last = points.at(-1)?.value ?? 0;
  const growth = points.length > 1 && points[0].value ? Math.round((last / points[0].value - 1) * 100) : 0;
  const figures = FONTS[currentFont(tokens.fontFigures)]?.stack;
  return (
    <SlidePreview design={design}>
      <div style={{ position: "absolute", left: 64, top: 56, right: 64, color: design.text_color, fontFamily: FONTS[currentFont(tokens.fontBody)]?.stack }}>
        <div style={{ fontSize: design.title_size, fontWeight: 700, lineHeight: 1.15, fontFamily: FONTS[currentFont(tokens.fontHeading)]?.stack }}>Revenue grew {growth} % in eight months</div>
        <div style={{ display: "flex", gap: 48, marginTop: 48, height: 420 }}>
          <div style={{ width: 360, padding: 36, background: tones.soft, borderRadius: tokens.radius * 2, borderTop: `8px solid ${tones["cover-accent"]}` }}>
            <div style={{ fontSize: design.body_size }}>Revenue, June</div>
            <div style={{ fontSize: 84, fontWeight: 700, fontFamily: figures, marginTop: 16, whiteSpace: "nowrap" }}>€ {Math.round(last / 1000)}k</div>
            <div style={{ fontSize: design.body_size, color: tokens.good, marginTop: 12 }}>↗ {growth} % since November</div>
          </div>
          <div style={{ flex: 1, display: "flex", alignItems: "flex-end", gap: 20, borderBottom: `2px solid ${tokens.rule}` }}>
            {points.map((p, i) => <div key={p.period} style={{ flex: 1, height: `${(p.value / max) * 100}%`, background: i === points.length - 1 ? tokens.accent : tokens.data[0], borderRadius: `${tokens.radius}px ${tokens.radius}px 0 0` }} />)}
          </div>
        </div>
      </div>
    </SlidePreview>
  );
}
