// The slug a Metric gets from its name (GLOSSARY: Metric). One rule, shared by the writer (createMetric) and by the
// Starter Kit set-up, which checks its formulas against the slugs before any Metric exists.

/** A name as a slug: lower case letters and digits joined by hyphens; "metric" for a name with none of them. */
export const metricSlug = (name: string): string => {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "metric";
  // `offered` and `new` are routes under /metrics (an offered Metric page, the new-Metric form): no Metric takes them.
  return slug === "offered" || slug === "new" ? `${slug}-metric` : slug;
};
