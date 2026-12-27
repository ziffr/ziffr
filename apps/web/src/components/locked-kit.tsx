// A Metric a Locked Kit holds (GLOSSARY: Starter Kit, Kit Trial): no value, chart or setting, only the download of its
// values and the way to the kit, where it is removed or an Unlock Code is entered.
import Link from "next/link";
import { KIT_LOCKED } from "@ziffr/core/kit-lock";
import { DetailPage, PageCard } from "@/components/page-templates";
import { buttonVariants } from "@/components/ui/button";

/** The page of a locked Metric. `mayExport` is false for a Guest, who takes their own values from their account. */
export function LockedMetric({ name, slug, mayExport }: { name: string; slug: string; mayExport: boolean }) {
  return (
    <DetailPage title={name}>
      <PageCard title="Locked">
        <p className="mb-3 text-sm">{KIT_LOCKED}</p>
        <div className="flex flex-wrap gap-2">
          {mayExport && <a className={buttonVariants({ className: "min-h-11" })} href={`/metric-values?metric=${encodeURIComponent(slug)}`}>Export values</a>}
          <Link className={buttonVariants({ variant: "outline", className: "min-h-11" })} href="/settings/starter-kits">Starter Kits</Link>
        </div>
      </PageCard>
    </DetailPage>
  );
}
