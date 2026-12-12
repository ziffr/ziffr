// Picking single Metrics from an installed Pack, from New metric (spec 0072, ticket 1568; GLOSSARY: Pack, Metric
// Catalog). For people who may add a Pack, and the core decides again on every read and change. Adding another Pack is
// done on the Packs page, with everything it asks there.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Package } from "lucide-react";
import { mayAddPack } from "@ziffr/core/packs";
import { packMetricChoices, PICK_METRICS_MAX } from "@ziffr/core/pack-pick";
import { PACKS_PAGE } from "@/app/use-pack/paths";
import { FormPage } from "@/components/page-templates";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { buttonVariants } from "@/components/ui/button";
import { currentActor } from "@/lib/viewer";
import { PackPicker } from "./picker";

export default async function FromPackPage({ searchParams }: { searchParams: Promise<{ pack?: string; key?: string }> }) {
  const sp = await searchParams;
  const actor = await currentActor();
  if (!mayAddPack(actor)) notFound();
  const packs = await packMetricChoices(actor);
  return (
    <FormPage
      trail={<Breadcrumb><BreadcrumbList><BreadcrumbItem><BreadcrumbLink render={<Link href="/metrics/new" />}>New metric</BreadcrumbLink></BreadcrumbItem><BreadcrumbSeparator /><BreadcrumbItem><BreadcrumbPage>From a Starter Kit</BreadcrumbPage></BreadcrumbItem></BreadcrumbList></Breadcrumb>}
      title="Metrics from a Starter Kit"
      keepOnPhone sub="Tick what you want. Only those Metrics are made: no dashboard, deck, Workflow or message. You are asked before one is made a second time."
    >
      <div className="space-y-6">
        {packs.map((p) => <PackPicker key={p.installId} pack={p} max={PICK_METRICS_MAX} start={String(p.installId) === sp.pack ? p.entries.filter((e) => e.key === sp.key && e.onePer === null).map((e) => e.key) : []} />)}
        {!packs.length && <p className="text-sm text-muted-foreground">No Starter Kit with Metrics is added yet. Add one on the Starter Kits page, then pick from it here.</p>}
        <Link href={PACKS_PAGE} className={buttonVariants({ variant: "outline", className: "max-sm:min-h-11" })}><Package aria-hidden className="size-4" /> {packs.length ? "Add another Starter Kit" : "Add a Starter Kit"}</Link>
      </div>
    </FormPage>
  );
}
