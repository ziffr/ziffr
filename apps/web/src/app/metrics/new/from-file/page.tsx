// Create Metrics from a file (spec 0115; GLOSSARY: Metric File): choose a CSV, see what each row would do, confirm. Only an
// Owner or Admin who may create Metrics; for anyone else the page is not found, as /metrics/new is for a Guest. The core
// decides again on every preview and every run.
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormPage } from "@/components/page-templates";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { isDemo } from "@/lib/auth";
import { currentActor } from "@/lib/viewer";
import { mayUseMetricFile } from "@ziffr/core/metrics-from-file-may";
import { MetricFileScreen } from "./screen";

export default async function MetricsFromFilePage() {
  // Not in the shared demo (the entry points are hidden there too); the core refuses it as well.
  if ((await isDemo()) || !mayUseMetricFile(await currentActor())) notFound();
  return (
    <FormPage
      wide
      trail={<Breadcrumb><BreadcrumbList><BreadcrumbItem><BreadcrumbLink render={<Link href="/metrics/new" />}>New metric</BreadcrumbLink></BreadcrumbItem><BreadcrumbSeparator /><BreadcrumbItem><BreadcrumbPage>From a file</BreadcrumbPage></BreadcrumbItem></BreadcrumbList></Breadcrumb>}
      title="Create Metrics from a file"
      keepOnPhone sub="Nothing is made until you have looked at every row and pressed the button."
    >
      <MetricFileScreen />
    </FormPage>
  );
}
