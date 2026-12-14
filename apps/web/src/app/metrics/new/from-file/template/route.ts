// The template of a Metric File (spec 0115; GLOSSARY: Metric File): the core makes the file for this person, the browser only
// saves it, nothing is recorded. For anyone who may not use the page, and in the demo, there is nothing here.
import { notFound } from "next/navigation";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { metricFileTemplate } from "@ziffr/core/metrics-from-file-template";

/** The template file. */
export async function GET() {
  // Not in the shared demo, as the entry points are hidden there too.
  if (await isDemo()) notFound();
  const body = metricFileTemplate(await currentActor());
  if (body === null) notFound();
  return new Response(body, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="metric-file-template.csv"', "cache-control": "private, no-store" },
  });
}
