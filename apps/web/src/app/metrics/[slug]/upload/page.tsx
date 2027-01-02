// The next file for one Metric (spec 0147; GLOSSARY: Spreadsheet Source, Metric): the drop area, then the same steps as
// the first time, without showing the cell again when it is found.
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { loadSpreadsheet } from "@/app/sources/spreadsheet/load";
import { SpreadsheetScreen } from "@/app/sources/spreadsheet/spreadsheet-screen";
import { isDemo } from "@/lib/auth";
import { getNumberStyle } from "@/lib/data";
import { currentActor } from "@/lib/viewer";

/** The page: only for a Metric this person may send values for, so anything else in the address is not found. */
export default async function MetricUploadPage({ params }: { params: Promise<{ slug: string }> }) {
  const [{ slug }, actor, demo] = await Promise.all([params, currentActor(), isDemo()]);
  if (demo) notFound();
  const [{ metrics, sources }, numberStyle] = await Promise.all([loadSpreadsheet(actor), getNumberStyle()]);
  const metric = metrics.find((m) => m.slug === slug);
  if (!metric) notFound();
  return (
    <div className="layout-reading flex min-w-0 flex-col gap-6">
      <div>
        <PageHeader title={metric.name} sub="Numbers from your spreadsheet" />
        <SpreadsheetScreen key={metric.id} metrics={[metric]} sources={sources} numberStyle={numberStyle} slug={slug} />
      </div>
    </div>
  );
}
