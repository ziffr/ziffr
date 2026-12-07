// The sample .pptx files of a deck (spec 0069; GLOSSARY: Deck, Deck Design): the sample deck in every kind of file and
// every Deck Design, the PowerPoint one in both emphases. CI validates them with Microsoft's Open XML validator, and the owner opens them in PowerPoint and
// Keynote. Test material: no screen imports it.
import { crc32, deflateSync } from "node:zlib";
import type { DeckDesignId } from "@ziffr/core/deck-drawing/designs";
import { writeDeckFile, type DeckFileKind } from "../write-deck-file";
import { sampleDrawing } from "./sample-deck";
import { DECK } from "../../slides/check/samples";

const chunk = (name: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(name, "latin1"), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};

/** A stand-in for a logo, made here because there is no browser to draw the Theme's SVG: a square and a bar. */
export function standInLogo(width: number, height: number): Uint8Array {
  const [w, h] = [Math.max(4, Math.round(width * 4)), Math.max(4, Math.round(height * 4))];
  const rows = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const square = x < h;
      const bar = x > h * 1.3 && y > h * 0.3 && y < h * 0.7;
      if (square || bar) rows.set([0x6b, 0x72, 0x80, 0xff], y * (1 + w * 4) + 1 + x * 4);
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", head), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]));
}

const KINDS: Record<DeckFileKind, string> = { powerpoint: "powerpoint-keynote", google: "google-slides", plain: "plain" };
const DESIGNS: DeckDesignId[] = ["band", "column", "column-right", "takeaway-bar", "editorial", "open", "big-number", "compact", "kicker"];

/** Every sample file with the name it is saved under. */
export async function sampleFiles(): Promise<{ name: string; bytes: Uint8Array }[]> {
  const files = [];
  for (const kind of Object.keys(KINDS) as DeckFileKind[]) {
    for (const design of DESIGNS) {
      // A plain file looks the same in both emphases, and the Google one differs from PowerPoint's in its fonts only.
      for (const emphasis of kind === "powerpoint" ? (["strong", "quiet"] as const) : (["strong"] as const)) {
        const bytes = await writeDeckFile(sampleDrawing(design, kind, "ziffr-light", { emphasis }), {
          kind,
          title: "Northwind monthly review",
          address: DECK.address,
          png: async (_src, width, height) => standInLogo(width, height),
        });
        files.push({ name: `ziffr-sample-${KINDS[kind]}-${design}${emphasis === "quiet" ? "-quiet" : ""}.pptx`, bytes });
      }
    }
  }
  return files;
}
