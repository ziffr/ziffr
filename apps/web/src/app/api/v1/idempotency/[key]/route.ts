// GET /api/v1/idempotency/{key} (ticket #2370; GLOSSARY: Access Key, Feed): what the calling key's own Idempotency-Key
// recorded, so a program that lost its connection can tell "still running" from "done" without sending the values again.
// Visibility: only the calling key's own rows; an unknown, expired or another key's Idempotency-Key is the same 404.
import { idempotencyStatus } from "@ziffr/core/api-submissions";
import { apiError, json, ownKeyRoute } from "@/lib/api";
import { IdempotencyKey, IdempotencyStatusAnswer } from "../../schemas";

/** The context Next.js hands a route whose folder is `[key]`. */
type KeyCtx = { params: Promise<{ key: string }> };

/** Answers `{ state, items_total, items_done, results, updated_at }` for the key's own Idempotency-Key, or 404. */
export const GET = ownKeyRoute(async (actor, req, _ctx: KeyCtx) => {
  // Read from the address and decoded exactly once here ("crm%2F2026-12-09" is "crm/2026-12-09"), so the key does not
  // depend on whether the framework decoded the segment already (a key may hold a "%" itself).
  const raw = new URL(req.url).pathname.split("/").pop() ?? "";
  let decoded: string;
  try { decoded = decodeURIComponent(raw); } catch { return apiError("invalid_request", "The Idempotency-Key is not valid."); }
  const key = IdempotencyKey.parse(decoded);
  const status = await idempotencyStatus(actor, key);
  if (!status) return apiError("not_found", "Not found.");
  return json(IdempotencyStatusAnswer.parse(status));
});
