// The Comparisons card of a Metric's Overview (GLOSSARY: Comparison, Metric). It reads this Metric's series and works the
// comparisons out itself, so the page can show the headline and the chart first and let this card stream in after them.
// It takes the slug, never the Metric: what it draws is worked out here from what this person sees (rule 3).
import { getAttainmentMethod, getMetricSeries, getNumberStyle, getYearStart } from "@/lib/data";
import { viewerId } from "@/lib/viewer";
import { visibleMetricIds } from "@/lib/access";
import { resolverFrom } from "@ziffr/core/compare";
import { CompareTable } from "@/components/compare-table";
import { PageCard } from "@/components/page-templates";
import { SegmentLinks } from "@/components/segment-links";
import type { Point } from "@ziffr/core/types";

/** Reads this Metric's series and its inputs' (cached for the request, shared with the page) and draws the Comparisons of one Metric the page has already checked this person sees. */
export async function ComparisonsCard({ slug, targets, full, toDateHref, fullHref }: { slug: string; targets: Point[]; full: boolean; toDateHref: string; fullHref: string }) {
  const [{ metrics, series, targets: aimedTargets, condensed }, yearStart, numberStyle, attainmentMethod, viewer] = await Promise.all([getMetricSeries(slug), getYearStart(), getNumberStyle(), getAttainmentMethod(), viewerId()]);
  const metric = metrics.find((m) => m.slug === slug);
  if (!metric) return null;
  // A Metric this person does not see has no name in anything worked out from the formula.
  const visible = await visibleMetricIds(viewer, metrics);
  const named = metrics.map((m) => (visible.has(m.id) ? m : { ...m, name: "a Metric not shared with you" }));
  const resolve = resolverFrom(named, series, { targets: aimedTargets, condensed, yearStart });
  return (
    <PageCard title="Comparisons" action={<SegmentLinks label="Comparison mode" items={[{ label: "To date", href: toDateHref, on: !full }, { label: "Full periods", href: fullHref, on: full }]} />}>
      <CompareTable numberStyle={numberStyle} attainmentMethod={attainmentMethod} metric={metric} resolve={resolve} targets={targets} full={full} yearStart={yearStart} figures={false} />
    </PageCard>
  );
}
