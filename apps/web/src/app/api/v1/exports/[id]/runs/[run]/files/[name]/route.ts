// GET /api/v1/exports/{id}/runs/{run}/files/{name} (spec 0132, ticket #3517; GLOSSARY: Export Run): one file of a run, byte
// for byte as written. SECURITY: the core checks the key, the export, the run and what the file holds at every fetch and
// writes it in the Audit Log; no cache may keep the answer (`no-store, private`).
import { apiExportFile } from "@ziffr/core/api-exports";
import { ApiError, keyRoute } from "@/lib/api";

/** Files being put together per key in this process. A file may be large and is held in memory, and the call limit counts
 * a call only once it has been answered. */
const open = new Map<number, number>();
const AT_ONCE = 2;

/** A run number as written in the path; anything else names no run. */
const number = (s: string) => (/^[1-9][0-9]{0,9}$/.test(s) ? Number(s) : 0);

/** The file, as CSV or JSON. */
export const GET = keyRoute<{ params: Promise<{ id: string; run: string; name: string }> }>("exports:read", async (actor, _req, ctx) => {
  const p = await ctx.params;
  const key = Number(actor.key?.id);
  const busy = open.get(key) ?? 0;
  if (busy >= AT_ONCE) throw new ApiError("rate_limited", `This key is already fetching ${AT_ONCE} files. Fetch them one after the other.`);
  open.set(key, busy + 1);
  const file = await apiExportFile(actor, p.id, number(p.run), p.name).finally(() => {
    const left = (open.get(key) ?? 1) - 1;
    if (left) open.set(key, left); else open.delete(key);
  });
  return new Response(file.content, {
    headers: {
      "content-type": file.name.endsWith(".csv") ? "text/csv; charset=utf-8" : "application/json; charset=utf-8",
      // The name is one the run itself lists (values, metrics, manifest), never what was sent.
      "content-disposition": `attachment; filename="${file.name}"`,
      "cache-control": "no-store, private",
      "x-content-type-options": "nosniff",
    },
  });
});
