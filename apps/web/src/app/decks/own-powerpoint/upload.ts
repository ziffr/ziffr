// Uploading an own PowerPoint file from the browser (spec 0118; GLOSSARY: Fill Spot): the raw body goes to
// /api/own-powerpoint, and the server decides everything again.

/** The file types the picker offers. */
export const PPTX_ACCEPT = ".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation";

/** Uploads one file: its id, or the words to show. */
export async function uploadOwnPowerpoint(file: File): Promise<{ id: string } | { error: string }> {
  try {
    const res = await fetch("/api/own-powerpoint", { method: "POST", headers: { "x-ziffr-upload": "1", "x-ziffr-name": encodeURIComponent(file.name) }, body: file });
    const answer = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
    return res.ok && answer.id ? { id: answer.id } : { error: answer.error ?? "The file could not be uploaded. Try again." };
  } catch {
    return { error: "The upload was cut off. Try again." };
  }
}
