// The Allowed range of a Metric as it travels with a copy of the Metric (GLOSSARY: Allowed range, Offered Metric, Workspace Export;
// spec 0107, ticket "travels"). Pure. A range travels only beside a Metric that takes values, and only when it has an end, so the
// output of a Metric without a range is exactly what it was before (old readers and old files never see an empty field).
import { hasRange, rangeOf } from "./allowed-range";

/** The two fields a copy carries for a Metric's range: both ends when it has one, nothing for a Derived Metric, a Total or a
 * Metric without a range. */
export function carriedRange(m: { allowed_min?: unknown; allowed_max?: unknown; formula?: string | null; total?: unknown } | null | undefined): { allowed_min?: number | null; allowed_max?: number | null } {
  if (!m || m.formula || m.total) return {};
  const r = rangeOf(m);
  return hasRange(r) ? { allowed_min: r.min, allowed_max: r.max } : {};
}
