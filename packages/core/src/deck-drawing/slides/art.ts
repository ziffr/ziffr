// A Deck's accent and cover art (spec 0069; GLOSSARY: Deck Design): both are named from closed lists, so a Pack file
// can choose a look but never send a colour, a shape or a picture of its own. The art is lines in the accent,
// in the place each design's cover gives it. It reads no data. Pure.
import type { DeckAccent, DeckCoverArt as CoverArt } from "@ziffr/pack/deck-description";
import type { Box, Obj, Pen } from "../objects";

export type { CoverArt, DeckAccent };

/** The colour of each accent a deck may name. */
export const ACCENTS = {
  orange: "#E8701A",
  blue: "#4C8DF6",
  violet: "#A78BFA",
  teal: "#2DB3A6",
  amber: "#F2B134",
  sky: "#4DABF7",
  rose: "#EC6A8C",
  slate: "#9AA4B2",
} as const satisfies Record<DeckAccent, string>;

/** Where the art was drawn: the kicker cover's place for it. */
const DRAWN: Box = { x: 64, y: 446, w: 660, h: 180 };

/** The art's lines, stretched into the place a cover gives them. Lines, boxes and positions follow the place's width and
 * height; circles and dots stay round. */
export function coverArt(pen: Pen, art: CoverArt, box: Box = DRAWN): Obj[] {
  const [sx, sy] = [box.w / DRAWN.w, box.h / DRAWN.h];
  const round = Math.min(sx, sy);
  const atX = (x: number) => box.x + (x - DRAWN.x) * sx;
  const atY = (y: number) => box.y + (y - DRAWN.y) * sy;
  const stroke = { color: "coveraccent" as const, width: 4 };
  const line = (x1: number, y1: number, x2: number, y2: number) => pen.line([atX(x1), atY(y1)], [atX(x2), atY(y2)], stroke);
  const path = (points: [number, number][]) => points.slice(1).map(([x, y], i) => line(points[i]![0], points[i]![1], x, y));
  const dot = (x: number, y: number) => pen.shape("ellipse", { x: atX(x) - 7, y: atY(y) - 7, w: 14, h: 14 }, { stroke, fill: "covertext" });
  const frame = (x: number, y: number, w: number, h: number) => pen.shape("rect", { x: atX(x), y: atY(y), w: w * sx, h: h * sy }, { stroke });
  const circle = (cx: number, cy: number, d: number) => pen.shape("ellipse", { x: atX(cx) - (d * round) / 2, y: atY(cy) - (d * round) / 2, w: d * round, h: d * round }, { stroke });
  const stairs = (tops: number[]) => tops.flatMap((y, i): [number, number][] => [[64 + i * 108, y], [172 + i * 108, y]]);
  const each = <T>(count: number, make: (i: number) => T) => Array.from({ length: count }, (_, i) => make(i));
  const drawings: Record<CoverArt, () => Obj[]> = {
    steps: () => [...path(stairs([614, 590, 566, 538, 506, 470])), dot(712, 470)],
    hairlines: () => [34, 52, 44, 66, 80, 72, 96, 112, 102, 128, 146, 138, 164, 180].map((h, i) => line(64 + i * 50, 626, 64 + i * 50, 626 - h)),
    area: () => [...path([[64, 622], ...stairs([576, 540, 556, 498, 522, 466]), [712, 622], [64, 622]])],
    wave: () => [0, 64].flatMap((down) => path(each(49, (i): [number, number] => [64 + i * 13.5, 520 + down - Math.sin((i / 8) * Math.PI) * 34]))),
    lanes: () => [420, 610, 300, 520, 648].flatMap((w, i) => [line(64, 462 + i * 38, 64 + w, 462 + i * 38), dot(64 + w, 462 + i * 38)]),
    rings: () => each(6, (i) => circle(134 + i * 102, 540, 140)),
    frames: () => each(6, (i) => frame(64 + i * 106, 530 - i * 18, 122, 96)),
    tracks: () => each(4, (i) => frame(64 + i * 44, 446 + i * 22, 652 - i * 88, 184 - i * 44)),
  };
  return [pen.group("Cover art", "Line art", drawings[art]())];
}
