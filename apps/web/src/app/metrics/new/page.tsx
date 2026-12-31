// The New metric page (spec 0150; GLOSSARY: Metric): the wizard in new-metric.tsx under its own header.
import { NewMetric, type NewMetricQuery } from "./new-metric";

/** New metric. */
export default async function NewMetricPage({ searchParams }: { searchParams: Promise<NewMetricQuery> }) {
  return <NewMetric sp={await searchParams} />;
}
