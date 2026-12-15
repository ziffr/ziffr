import { cn } from "@/lib/utils";

/** A quiet block in the shape of what is loading. Static: no shimmer. A `span`, so it may stand inside a paragraph. */
export function Bone({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block rounded-[var(--radius-control)] bg-[var(--accent)]", className)} />;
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
function HeaderBones() {
  return (
    <div className="mb-5">
      <Bone className="h-8 w-44 sm:h-9" />
      <Bone className="mt-2 h-5 w-64 max-w-full" />
    </div>
  );
}

/** A card of rows, in the shape of a list or table that is loading. */
function RowsBones({ rows = 5 }: { rows?: number }) {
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

/** A signed-out form page that loads (a form link, the combined form, a Schedule hand-off): the narrow card with its heading and fields, so nothing jumps. */
export function FormBones({ label, fields = 1 }: { label: string; fields?: number }) {
  return (
    <Loading label={label}>
      <div className="mx-auto max-w-md rounded-2xl p-2 sm:p-6">
        <div className="rounded-2xl border bg-background p-4 shadow-sm sm:p-6">
          <Bone className="mb-4 h-6 w-24" />
          <Bone className="h-4 w-40" />
          <Bone className="mt-2 h-7 w-56 max-w-full" />
          {Array.from({ length: fields }, (_, i) => <Bone key={i} className="mt-5 h-11 w-full" />)}
          <Bone className="mt-4 h-11 w-full" />
        </div>
      </div>
    </Loading>
  );
}

/** The action page that loads: the way back, then the card with its line of facts, the question and the buttons. */
export function ActionBones() {
  return (
    <Loading label="Loading">
      <div className="mx-auto max-w-3xl">
        <Bone className="mb-3 h-11 w-24" />
        <div className="stock rounded-[var(--radius-card)] p-5">
          <Bone className="h-5 w-64 max-w-full" />
          <Bone className="mt-5 h-6 w-4/5" />
          <Bone className="mt-3 h-4 w-48" />
          <div className="mt-5 flex gap-3">
            <Bone className="h-11 w-28" />
            <Bone className="h-11 w-40" />
          </div>
        </div>
      </div>
    </Loading>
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
