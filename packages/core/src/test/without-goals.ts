// Test helper: a Starter Kit without its Goal (GLOSSARY: Starter Kit, Rating, Goal tile), for cases about what else in a kit
// asks for a Ziffr release: a Rating raises the minimum and would hide it.
type Widget = { view: string; slots?: number[] };
type Board = { slots: { suggests?: string }[]; widgets: Widget[] };
type Kit = { format: string; ziffr?: string; contents: { metrics?: unknown[]; dashboards?: unknown[] } };

/** A copy of the kit without its Ratings, their Goal tiles and Slots, stating the minimum it had before. */
export function withoutKitGoals<T extends object>(kit: T): T {
  const copy = structuredClone(kit) as unknown as Kit;
  const metrics = (copy.contents.metrics ?? []) as { key: string; metric: { kind?: string } }[];
  const gone = new Set(metrics.filter((e) => e.metric.kind === "rating").map((e) => e.key));
  if (!gone.size) return copy as unknown as T;
  copy.contents.metrics = metrics.filter((e) => !gone.has(e.key));
  for (const { template } of (copy.contents.dashboards ?? []) as { template: Board }[]) {
    const open = template.slots.map((_, i) => i).filter((i) => !gone.has(template.slots[i].suggests ?? ""));
    template.widgets = template.widgets.filter((w) => w.view !== "goal").map((w) => (w.slots ? { ...w, slots: w.slots.flatMap((i) => (open.includes(i) ? open.indexOf(i) : [])) } : w));
    template.slots = open.map((i) => template.slots[i]);
  }
  return { ...copy, format: "ziffr.pack/3", ziffr: ">=0.56" } as unknown as T;
}
