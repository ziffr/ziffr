// A Deck's accent and cover art (spec 0069; GLOSSARY: Deck Design): both are named from closed lists, so a Pack file
// can choose a look but never send a colour, a shape or a picture of its own. The art is lines in the accent
// across the foot of a kicker cover. It reads no data. Pure.
import type { DeckAccent, DeckCoverArt as CoverArt } from "@ziffr/pack/deck-description";
import type { Obj, Pen } from "../objects";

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

/** The art's lines, between x 64 and 724 and y 446 and 626. */
export function coverArt(pen: Pen, art: CoverArt): Obj[] {
  const stroke = { color: "coveraccent" as const, width: 4 };
  const line = (x1: number, y1: number, x2: number, y2: number) => pen.line([x1, y1], [x2, y2], stroke);
  const path = (points: [number, number][]) => points.slice(1).map(([x, y], i) => line(points[i]![0], points[i]![1], x, y));
  const dot = (x: number, y: number) => pen.shape("ellipse", { x: x - 7, y: y - 7, w: 14, h: 14 }, { stroke, fill: "covertext" });
  const stairs = (tops: number[]) => tops.flatMap((y, i): [number, number][] => [[64 + i * 108, y], [172 + i * 108, y]]);
  const each = <T>(count: number, make: (i: number) => T) => Array.from({ length: count }, (_, i) => make(i));
  const drawings: Record<CoverArt, () => Obj[]> = {
    steps: () => [...path(stairs([614, 590, 566, 538, 506, 470])), dot(712, 470)],
    hairlines: () => [34, 52, 44, 66, 80, 72, 96, 112, 102, 128, 146, 138, 164, 180].map((h, i) => line(64 + i * 50, 626, 64 + i * 50, 626 - h)),
    area: () => [...path([[64, 622], ...stairs([576, 540, 556, 498, 522, 466]), [712, 622], [64, 622]])],
    wave: () => [0, 64].flatMap((down) => path(each(49, (i): [number, number] => [64 + i * 13.5, 520 + down - Math.sin((i / 8) * Math.PI) * 34]))),
    lanes: () => [420, 610, 300, 520, 648].flatMap((w, i) => [line(64, 462 + i * 38, 64 + w, 462 + i * 38), dot(64 + w, 462 + i * 38)]),
    rings: () => each(6, (i) => pen.shape("ellipse", { x: 64 + i * 102, y: 470, w: 140, h: 140 }, { stroke })),
    frames: () => each(6, (i) => pen.shape("rect", { x: 64 + i * 106, y: 530 - i * 18, w: 122, h: 96 }, { stroke })),
    tracks: () => each(4, (i) => pen.shape("rect", { x: 64 + i * 44, y: 446 + i * 22, w: 652 - i * 88, h: 184 - i * 44 }, { stroke })),
  };
  return [pen.group("Cover art", "Line art", drawings[art]())];
}
