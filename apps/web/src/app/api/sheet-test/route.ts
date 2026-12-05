// TEMPORARY test for ticket #1713, remove after the formula test.
// GET /api/sheet-test: a made-up CSV for trying IMPORTDATA in Google Sheets and Excel. No sign-in, no database, no real data.

export const dynamic = "force-dynamic";

/** Answers three made-up rows; Revenue and the last column change every minute so a refresh shows. */
export function GET(req: Request) {
  const now = new Date();
  console.log(`sheet-test ${now.toISOString()} ua=${req.headers.get("user-agent") ?? "-"} xff=${req.headers.get("x-forwarded-for") ?? "-"}`);
  const at = now.toISOString();
  const body = ["Metric,Period,Value,Fetched at", `Revenue,2026-11,${12000 + now.getUTCMinutes()},${at}`, `Visits,2026-11,6789,${at}`, `Churn,2026-11,2.4,${at}`].join("\n") + "\n";
  return new Response(body, { headers: { "content-type": "text/csv; charset=utf-8", "cache-control": "no-store" } });
}
