// The shared front of the canvas read routes (GLOSSARY: Widget): GET /api/canvas/series and /api/canvas/goals-overview. Both answer one signed-in person from the
// core, which returns only what that person may see; this part refuses a request from another site, checks the shape of `ids` before the core is asked, asks the
// core with the person as the Actor, and maps a refusal to a plain 403. One copy, so a rule here is never fixed in one route and forgotten in the other.
import { NextResponse } from "next/server";
import { Forbidden } from "@ziffr/core/actor";
import type { Actor } from "@ziffr/core/actor";
import { currentActor } from "@/lib/viewer";

const headers = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" };

/** Answers a canvas GET: same-origin only, `ids` as at most `max` whole numbers (`tooMany` is the sentence when not), then `answer` with the person and the checked ids. */
// uncached: one read per canvas id, which differs per call
export async function canvasRead(
  req: Request,
  max: number,
  tooMany: string,
  answer: (actor: Actor, ids: number[], params: URLSearchParams) => Promise<unknown>,
): Promise<NextResponse> {
  // Only this app's own pages ask; another site cannot read the answer anyway (no CORS), and this says so early.
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return NextResponse.json({ error: "Not from this site." }, { status: 403, headers });
  const params = new URL(req.url).searchParams;
  // Whole numbers only and a short list: anything else is refused before the core is asked.
  const parts = (params.get("ids") ?? "").split(",").filter(Boolean);
  if (parts.length > max || !parts.every((p) => /^\d{1,12}$/.test(p))) return NextResponse.json({ error: tooMany }, { status: 400, headers });
  try {
    return NextResponse.json(await answer(await currentActor(), parts.map(Number), params), { headers });
  } catch (e) {
    if (e instanceof Forbidden) return NextResponse.json({ error: "Not allowed." }, { status: 403, headers });
    throw e;
  }
}

/** The most characters of the `q` a batched Goals read may carry: a dashboard's widgets, each with up to MANY_RATINGS_MAX ids, fit well inside. */
const BATCH_QUERY_MAX = 20_000;

/** Answers the batched Goals read (GET /api/canvas/goals?q=[{kind, query}]): same-origin only, each ask's `query` is the query string its own route takes (ids=1,2 or
 * all=1, plus scale or period) and is checked the same way: whole numbers, a short list. Then `answer` with the person and the checked asks. */
// uncached: one read per request, which differs per call
export async function canvasBatchRead(
  req: Request,
  max: number,
  answer: (actor: Actor, asks: Record<string, unknown>[]) => Promise<unknown>,
): Promise<NextResponse> {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return NextResponse.json({ error: "Not from this site." }, { status: 403, headers });
  const bad = (error: string) => NextResponse.json({ error }, { status: 400, headers });
  const raw = new URL(req.url).searchParams.get("q") ?? "";
  if (raw.length > BATCH_QUERY_MAX) return bad("That is too long.");
  let list: unknown;
  try { list = JSON.parse(raw); } catch { return bad("q must be a list."); }
  if (!Array.isArray(list) || list.length > 24) return bad("q must be a short list.");
  const asks: Record<string, unknown>[] = [];
  for (const item of list) {
    const it = item as { kind?: unknown; query?: unknown } | null;
    if (!it || typeof it.kind !== "string" || typeof it.query !== "string" || it.query.length > 2000) return bad("Each ask needs a kind and a query.");
    const params = new URLSearchParams(it.query);
    const parts = (params.get("ids") ?? "").split(",").filter(Boolean);
    if (parts.length > max || !parts.every((p) => /^\d{1,12}$/.test(p))) return bad(`ids must be up to ${max} whole numbers.`);
    asks.push({ kind: it.kind, metricIds: parts.map(Number), ratingSource: params.get("all") === "1" ? "all" : null, scaleKey: params.get("scale"), period: params.get("period") });
  }
  try {
    return NextResponse.json(await answer(await currentActor(), asks), { headers });
  } catch (e) {
    if (e instanceof Forbidden) return NextResponse.json({ error: "Not allowed." }, { status: 403, headers });
    throw e;
  }
}
