// GET /content-record?item=deck:1&item=deck_template:2&links=1 (spec 0084 C5, spec 0065; GLOSSARY: Content, Audit Log): the
// record of the Content a person is about to delete, as a ZIP file. The core checks what they may see and delete, and writes
// the download in the Audit Log, which is what unlocks the deletion; the route passes on kinds and ids as plain values.
import { CONTENT_DELETE_MAX, exportContentRecord } from "@ziffr/core/content-delete";
import { fileDownload } from "@/lib/file-download";

/** The file, 403 for anyone who may not, 400 with the reason when it cannot be made. */
export function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  // Untrusted: at most one more than the limit is read, so the core can refuse a longer list in words.
  const items = q.getAll("item").slice(0, CONTENT_DELETE_MAX + 1).map((x) => { const [kind, id] = x.slice(0, 40).split(":"); return { kind, id: Number(id) }; });
  return fileDownload(req, async (actor) => {
    const { zip, filename } = await exportContentRecord(actor, items, { viewLinks: q.get("links") === "1" });
    return { body: new Uint8Array(zip), type: "application/zip", filename };
  });
}
