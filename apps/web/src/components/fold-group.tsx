// A foldable card with a title and a short summary on its closed line (used by Create metric and the Targets tab).
// The content stays mounted while folded, so unsaved edits survive.

/** A card that folds: title, one-line summary beside it, and the content below when open. */
export function FoldGroup({ title, summary, open = false, children }: { title: string; summary: string; open?: boolean; children: React.ReactNode }) {
  return (
    <details open={open} className="stock group rounded-[var(--radius-card)] p-5">
      <summary className="cursor-pointer font-medium marker:text-muted-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4">
        {title}
        <span className="ml-2 text-sm font-normal text-muted-foreground">{summary}</span>
      </summary>
      <div className="mt-4">{children}</div>
    </details>
  );
}
