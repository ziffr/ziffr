// A Theme's SVG logo as a PNG for a deck's file (spec 0069; GLOSSARY: Theme): PowerPoint, Keynote and Google Slides do
// not all show an SVG. Runs in the browser. A picture drawn this way runs no script and fetches nothing.

/** Four pixels of the picture for each of the slide's, so it stays sharp on a projector; and no side past this. */
const SCALE = 4;
const LARGEST = 2048;

/** The picture of a data address as PNG bytes in the shape it takes on the slide, or null where the browser cannot. */
export async function rasterise(src: string, width: number, height: number): Promise<Uint8Array | null> {
  if (!src.startsWith("data:image/") || !(width > 0) || !(height > 0)) return null;
  const image = new Image();
  image.src = src;
  try {
    await image.decode();
    const scale = Math.min(SCALE, LARGEST / width, LARGEST / height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    // Fitted whole and centred, as the screen shows it (object-fit: contain).
    const natural = { w: image.naturalWidth || canvas.width, h: image.naturalHeight || canvas.height };
    const fit = Math.min(canvas.width / natural.w, canvas.height / natural.h);
    const w = natural.w * fit;
    const h = natural.h * fit;
    canvas.getContext("2d")?.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  } catch {
    return null;
  }
}
