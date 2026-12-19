// GLOSSARY: Widget. Where a Widget's side panel (Ask a question, History, ...) opens next to the Widget's frame.
// Beside the frame when there is room on that side of the screen; otherwise over the frame's top edge inside the screen
// (a Widget in the presenter view fills the whole screen, so "right of the frame" is off screen).
export type PanelSide = "right" | "left" | "bottom";

/** Which side of the frame the panel opens on, so it always lands inside the viewport. */
export function panelSide(frame: { left: number; right: number }, viewportWidth: number, panelWidth: number, gap = 8): PanelSide {
  if (frame.right + gap + panelWidth <= viewportWidth) return "right";
  if (frame.left - gap - panelWidth >= 0) return "left";
  return "bottom";
}
