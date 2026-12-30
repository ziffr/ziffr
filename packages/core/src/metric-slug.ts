// The slug a Metric gets from its name (GLOSSARY: Metric). One rule, shared by the writer (createMetric) and by the
// Starter Kit set-up, which checks its formulas against the slugs before any Metric exists.

/** A name as a slug: lower case letters and digits joined by hyphens; "metric" for a name with none of them. */
export const baseSlug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "metric";

/** `offered` and `new` are routes under /metrics (an offered Metric page, the new-Metric form): no Metric takes them. */
export const offRoutes = (slug: string): string => (slug === "offered" || slug === "new" ? `${slug}-metric` : slug);

/** The slug a new Metric gets, before the suffix for a taken name. */
export const metricSlug = (name: string): string => offRoutes(baseSlug(name));
