// GET /api/v1/exports/{id}/runs/{run}/files/{name} (spec 0132, ticket #3517; GLOSSARY: Export Run): one file of a run, byte
// for byte as written. SECURITY: the core checks the key, the export, the run and what the file holds at every fetch and
// writes it in the Audit Log; no cache may keep the answer (`no-store, private`).
import { apiExportFile } from "@ziffr/core/api-exports";
import { ApiError, keyRoute } from "@/lib/api";
import { heldBody, PER_KEY, takeSlot } from "@/lib/held-body";

/** A run number as written in the path; anything else names no run. */
const number = (s: string) => (/^[1-9][0-9]{0,9}$/.test(s) ? Number(s) : 0);

/** The file, as CSV or JSON. */
export const GET = keyRoute<{ params: Promise<{ id: string; run: string; name: string }> }>("exports:read", async (actor, req, ctx) => {
  const p = await ctx.params;
  const release = takeSlot(Number(actor.key?.id), actor.workspaceId);
  if (!release) throw new ApiError("rate_limited", `Too many files are being fetched; a key fetches at most ${PER_KEY} at once. Fetch them one after the other.`);
  const file = await apiExportFile(actor, p.id, number(p.run), p.name).catch((e: unknown) => { release(); throw e; });
  const bytes = new TextEncoder().encode(file.content);
  // Nobody reads the body of a HEAD request (Next answers it with this handler), so it takes none and keeps no slot.
  const head = req.method === "HEAD";
  if (head) release();
  return new Response(head ? null : heldBody(bytes, release, req.signal), {
    headers: {
      "content-length": String(bytes.length),
      "content-type": file.name.endsWith(".csv") ? "text/csv; charset=utf-8" : "application/json; charset=utf-8",
      // The name is one the run itself lists (values, metrics, manifest), never what was sent.
      "content-disposition": `attachment; filename="${file.name}"`,
      "cache-control": "no-store, private",
      "x-content-type-options": "nosniff",
    },
  });
});
