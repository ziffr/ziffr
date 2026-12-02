"use client";
// The small chart on an Action page (GLOSSARY: Action): from the tablet width up it loads when seen; on a phone there is none until
// the person asks for it ("Show chart"), so the page is as fast as its text. Nothing here decides what may be seen.
import { useState, type ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { LazyMetricChart } from "@/components/lazy-metric-chart";

/** The chart around the Action's period: hidden on a phone behind a "Show chart" button. */
export function ActionChart(props: ComponentProps<typeof LazyMetricChart>) {
  const [shown, setShown] = useState(false);
  return (
    <div className="mt-4">
      {/* Hidden with CSS on a phone: a hidden box is never "seen", so its chart code is not fetched. */}
      <div className="max-sm:hidden"><LazyMetricChart {...props} /></div>
      <div className="sm:hidden">
        {shown ? <LazyMetricChart {...props} /> : (
          <Button type="button" variant="outline" className="min-h-11" onClick={() => setShown(true)}>Show chart</Button>
        )}
      </div>
    </div>
  );
}
