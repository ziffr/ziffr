// The read-only building blocks of a Metric's settings card (GLOSSARY: Metric, Offered Metric): a titled block, a label with its value, and the
// plain words for which way is good. Shared by the Metric page and the page of an Offered Metric, so the two read alike.
/** The plain words for which way is good, on the Settings card; the rest of the screens keep the Polarity labels. */
export const BETTER_WHEN: Record<string, string> = { higher: "Higher", lower: "Lower", target: "Closer to target" };

/** A titled block of the Settings card: a small header, and a rule above every block but the first. */
export function SettingsGroup({ title, first = false, children }: { title: string; first?: boolean; children: React.ReactNode }) {
  return (
    <section className={first ? "" : "border-t border-border pt-4"}>
      <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</h3>
      <dl className="space-y-3">{children}</dl>
    </section>
  );
}

/** One label and its value: stacked on a phone, a label column of 12rem from sm up; help sits under the value. */
export function Row({ k, help, children }: { k: string; help?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-x-4">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="min-w-0">
        {children}
        {help && <p className="mt-1.5 max-w-prose text-xs text-muted-foreground">{help}</p>}
      </dd>
    </div>
  );
}
