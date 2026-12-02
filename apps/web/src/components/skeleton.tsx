import { cn } from "@/lib/utils";

/** A quiet block in the shape of what is loading. Static: no shimmer. */
export function Bone({ className }: { className?: string }) {
  return <div aria-hidden className={cn("rounded-[var(--radius-control)] bg-[var(--accent)]", className)} />;
}

export function Loading({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** The page header's place while a page loads: a title and a line under it, as tall as `PageHeader`, so nothing jumps. */
export function HeaderBones() {
  return (
    <div className="mb-5">
      <Bone className="h-8 w-44 sm:h-9" />
      <Bone className="mt-2 h-5 w-64 max-w-full" />
    </div>
  );
}

/** A card of rows, in the shape of a list or table that is loading. */
export function RowsBones({ rows = 5 }: { rows?: number }) {
  return (
    <div className="stock rounded-[var(--radius-card)]">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex min-h-16 items-center gap-6 border-b border-border px-4 py-3 last:border-0">
          <Bone className="h-5 w-44 max-w-[55%]" />
          <Bone className="ml-auto h-5 w-20" />
        </div>
      ))}
    </div>
  );
}

/** A page that loads: header, optional cards, then a list. Each route's `loading.tsx` picks the shape that matches its screen. */
export function PageBones({ label, rows = 5, cards = 0 }: { label: string; rows?: number; cards?: number }) {
  return (
    <Loading label={label}>
      <HeaderBones />
      <div className="flex min-w-0 flex-col gap-6">
        {cards > 0 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: cards }, (_, i) => <div key={i} className="stock h-28 rounded-[var(--radius-card)]" />)}
          </div>
        )}
        <RowsBones rows={rows} />
      </div>
    </Loading>
  );
}
