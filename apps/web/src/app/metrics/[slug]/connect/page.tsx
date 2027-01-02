// "Connect it" (spec 0150; GLOSSARY: Metric, Feed): the last step of New metric again, for a Metric that was meant to
// get its numbers from a spreadsheet or system. A Metric that is not there, not seen or not this person's to connect
// all answer the same.
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { visibleMetricIds } from "@/lib/access";
import { getMetricSeries } from "@/lib/data";
import { viewerId } from "@/lib/viewer";
import { connectData } from "../../connect-actions";
import { ConnectStep } from "../../connect-step";

/** The page. */
export default async function ConnectMetricPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ partly?: string; way?: string }> }) {
  const [{ slug }, { partly, way: asked }] = await Promise.all([params, searchParams]);
  const [{ metrics }, viewer] = await Promise.all([getMetricSeries(slug), viewerId()]);
  const metric = metrics.find((m) => m.slug === slug);
  const visible = await visibleMetricIds(viewer, metrics);
  const data = metric && visible.has(metric.id) ? await connectData(metric.id) : null;
  if (!data) notFound();
  // The Settings tab's "Change source" names the way in the address; anything else there is ignored.
  const way = asked === "spreadsheet" || asked === "system" ? asked : data.connection.connectWay ?? (data.connection.file ? "spreadsheet" : "system");
  return (
    <div className="layout-reading flex min-w-0 flex-col gap-4">
      <PageHeader title={`Connect “${data.connection.name}”`} keepOnPhone sub={way === "spreadsheet" ? "Get its numbers from your spreadsheet." : "Get its numbers from your system."} />
      {partly && <p role="status" className="text-sm text-destructive">Not everything chosen could be saved. Look over the settings on its page.</p>}
      <ConnectStep key={data.connection.id} initial={data} way={way} />
    </div>
  );
}
